type Level = "info" | "warn" | "error";
type Metadata = Record<string, string | number | boolean | undefined>;

interface SerializedError {
  name: string;
  message: string;
  stack?: string;
}

type Fields = Record<
  string,
  string | number | boolean | undefined | SerializedError
>;

const serializeError = (error: unknown): SerializedError | string =>
  error instanceof Error
    ? { name: error.name, message: error.message, stack: error.stack }
    : String(error);

const enabled = process.env.NODE_ENV !== "test";

const write = (level: Level, message: string, fields: Fields) => {
  if (!enabled) return;
  const entry = {
    level,
    message,
    timestamp: new Date().toISOString(),
    app: "sync-server",
    ...fields,
  };
  process.stdout.write(`${JSON.stringify(entry)}\n`);
};

/** One JSON line per entry on stdout, silent under `bun test`. */
const createLogger = (fields: Fields = {}) => ({
  withMetadata: (metadata: Metadata) =>
    createLogger({ ...fields, ...metadata }),
  withError: (error: unknown) =>
    createLogger({ ...fields, error: serializeError(error) }),
  info: (message: string) => write("info", message, fields),
  warn: (message: string) => write("warn", message, fields),
  error: (message: string) => write("error", message, fields),
});

export const logger = createLogger();
