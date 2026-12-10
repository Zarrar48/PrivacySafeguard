export const TABLE_ACCEPT: Record<string, string[]> = {
  'text/csv': ['.csv'],
  'text/tab-separated-values': ['.tsv'],
  'text/plain': ['.txt'],
  'application/vnd.ms-excel': ['.xls', '.csv'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
};

export const TABLE_EXTENSIONS = '.csv, .tsv, .txt, .xlsx or .xls';

export const TABLE_TYPE_ERROR =
  'Only .csv, .tsv, .txt, .xlsx and .xls files are supported. Macro workbooks (.xlsm) are not.';
