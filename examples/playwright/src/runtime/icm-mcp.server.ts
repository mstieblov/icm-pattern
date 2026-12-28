import { projectIntentsToMcpTools } from '../../../../reference/ts/doctor.ts';
import { allIntents } from './registry.ts';

/**
 * Optional MCP Tool Manifest Exporter (not required for CI or Playwright test execution).
 * Register in `.mcp.json` / `.cursor/mcp.json` only when you want AI coding agents
 * to discover your Intent contracts as typed domain tools.
 */
const tools = projectIntentsToMcpTools(allIntents);
console.log(JSON.stringify({ protocol: 'mcp-tools-manifest/v1', tools }, null, 2));
