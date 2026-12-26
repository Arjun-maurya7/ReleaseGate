import { parse } from 'csv-parse/sync';
import path from 'node:path';
import { ApiError } from './ApiError.js';

export const REQUIRED_METRIC_COLUMNS = [
  'timestamp',
  'latencyMs',
  'errorRate',
  'cpuUsage',
  'memoryUsage',
  'throughput',
];

const hasBinaryBytes = (buffer) => buffer.includes(0);

/**
 * Parses and content-validates a CSV or JSON metric file buffer.
 * Never trusts filename extension alone.
 */
export const parseMetricsUploadBuffer = (file) => {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw ApiError.badRequest('Uploaded file is empty');
  }

  if (hasBinaryBytes(file.buffer)) {
    throw new ApiError(
      415,
      'Uploaded file appears to be binary content. Only UTF-8 CSV or JSON text files are allowed.',
      null,
      'INVALID_FILE_CONTENT'
    );
  }

  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();
  const rawText = file.buffer.toString('utf8').replace(/^\uFEFF/, '').trim();

  if (!rawText) {
    throw ApiError.badRequest('Uploaded file contains no data');
  }

  const looksJson =
    ext === '.json' ||
    mime === 'application/json' ||
    mime === 'text/json' ||
    rawText.startsWith('[') ||
    rawText.startsWith('{');

  if (looksJson) {
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw ApiError.badRequest('Invalid JSON content in uploaded file');
    }

    const rows = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.samples)
        ? parsed.samples
        : null;

    if (!rows) {
      throw ApiError.badRequest(
        'JSON file must contain an array of metric samples or an object with a "samples" array'
      );
    }

    if (rows.length === 0) {
      throw ApiError.badRequest('Uploaded JSON file contains zero metric samples');
    }

    return {
      source: 'json',
      rows: rows.map((row, idx) => ({ rowNumber: idx + 1, raw: row })),
    };
  }

  // Parse as CSV
  let records;
  try {
    records = parse(rawText, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
    });
  } catch (err) {
    throw ApiError.badRequest(`Invalid CSV content: ${err.message}`);
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw ApiError.badRequest('Uploaded CSV file contains no data rows');
  }

  // Validate required header columns exist before row-by-row validation
  const headers = Object.keys(records[0]);
  const missingHeaders = REQUIRED_METRIC_COLUMNS.filter((col) => !headers.includes(col));
  if (missingHeaders.length > 0) {
    throw ApiError.badRequest(
      `CSV file is missing required column(s): ${missingHeaders.join(', ')}`,
      missingHeaders.map((field) => ({
        location: 'header',
        field,
        message: `Missing required CSV column '${field}'`,
      }))
    );
  }

  return {
    source: 'csv',
    rows: records.map((row, idx) => ({ rowNumber: idx + 2, raw: row })), // row 1 is header
  };
};
