/** 174.5 -> "174,5" */
export const formatDecimal = (value, digits = 1) => Number(value).toLocaleString('de-DE', { maximumFractionDigits: digits });
