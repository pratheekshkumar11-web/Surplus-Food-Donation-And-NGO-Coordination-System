/**
 * Redact embedded credentials from connection strings before writing to logs.
 */
export function redactSecrets(text) {
  if (typeof text !== "string") {
    return text;
  }

  return text.replace(
    /(postgres(?:ql)?:\/\/)([^:\s@]+):([^@\s]+)@/gi,
    "$1***:***@"
  );
}

function formatMessage(level, message, meta = null) {
  const timestamp = new Date().toISOString();
  const safeMessage = redactSecrets(String(message));

  if (meta && Object.keys(meta).length > 0) {
    const safeMeta = redactSecrets(JSON.stringify(meta));
    return `[${timestamp}] [${level}] ${safeMessage} ${safeMeta}`;
  }

  return `[${timestamp}] [${level}] ${safeMessage}`;
}

export const logger = {
  info(message, meta) {
    console.log(formatMessage("INFO", message, meta));
  },
  warn(message, meta) {
    console.warn(formatMessage("WARN", message, meta));
  },
  error(message, meta) {
    console.error(formatMessage("ERROR", message, meta));
  },
};
