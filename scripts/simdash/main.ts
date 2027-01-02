import { command } from './command';

const args = process.argv.slice(2);
try {
  const result = await command(args);
  for (const warning of result.warnings ?? []) console.error(warning);
  if ('error' in result) {
    console.error(result.error);
    process.exitCode = 1;
  } else {
    console.log(args.includes('--json') ? JSON.stringify(result.data) : result.text);
    if (result.failed) process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
