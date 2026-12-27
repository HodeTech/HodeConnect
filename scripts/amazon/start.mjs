// No sandbox transport is qualified for the current email API.
// Stop before reading profiles, creating infrastructure or requesting AWS credentials.
console.error(
  "Yerel denemeler için pnpm demo:portal kullanın. Bu sürümde SES sandbox konsolu kapalı.",
);
process.exitCode = 1;
