import {
  logger,
  consoleTransport,
  ConsoleTransportOptions,
  transportFunctionType,
} from "react-native-logs";

const consoleWarnTransport: transportFunctionType<
  ConsoleTransportOptions
> = props => {
  if (props.level.severity === 2) {
    console.warn(props.msg);
  }
};

const LOGGER = logger.createLogger({
  levels: {
    debug: 0,
    info: 1,
    warn: 2,
    error: 3,
  },
  transport: [consoleTransport, consoleWarnTransport],
  severity: __DEV__ ? "debug" : "error",
  transportOptions: {
    colors: {
      debug: "white",
      info: "blueBright",
      warn: "yellowBright",
      error: "redBright",
    },
    extensionColors: {
      HOME: "magenta",
      VIDEO: "green",
      CONTENT: "yellow",
    },
  },
  // enabledExtensions: nonDebug,
});

export default LOGGER;
