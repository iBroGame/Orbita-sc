import fs from "node:fs";
import path from "node:path";
import {
  buildActionMapsPaths,
  parseActionMapsXml,
  STANDARD_ACTIONMAPS_PATHS,
  type ActionMapsParseResult,
} from "../shared/actionmaps.ts";

export interface LocalActionMapsResult {
  found: boolean;
  filePath: string | null;
  checkedPaths: string[];
  parsed: ActionMapsParseResult;
}

export function findActionMapsFile(customPath?: string, installRoot?: string): {
  filePath: string | null;
  checkedPaths: string[];
} {
  const candidates: string[] = [];
  if (customPath) candidates.push(path.resolve(customPath));
  if (installRoot) candidates.push(...buildActionMapsPaths(installRoot));

  const envRoot = process.env.SC_INSTALL_DIR;
  if (envRoot) candidates.push(...buildActionMapsPaths(envRoot));

  const programFiles = process.env.PROGRAMFILES;
  if (programFiles) {
    candidates.push(
      ...buildActionMapsPaths(path.join(programFiles, "Roberts Space Industries", "StarCitizen")),
    );
  }

  candidates.push(...STANDARD_ACTIONMAPS_PATHS);

  const unique = Array.from(new Set(candidates));
  for (const candidate of unique) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return { filePath: candidate, checkedPaths: unique };
      }
    } catch {
      // ignore inaccessible paths
    }
  }
  return { filePath: null, checkedPaths: unique };
}

export function loadLocalActionMaps(customPath?: string, installRoot?: string): LocalActionMapsResult {
  const { filePath, checkedPaths } = findActionMapsFile(customPath, installRoot);
  if (!filePath) {
    return {
      found: false,
      filePath: null,
      checkedPaths,
      parsed: parseActionMapsXml(""),
    };
  }
  const xml = fs.readFileSync(filePath, "utf8");
  return {
    found: true,
    filePath,
    checkedPaths,
    parsed: parseActionMapsXml(xml),
  };
}

// Direct CLI execution: npx tsx bridge/actionmaps-cli.ts [optional/path/to/actionmaps.xml]
const isMain =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.basename(process.argv[1]).includes("actionmaps-cli");

if (isMain) {
  const customArg = process.argv[2];
  const result = loadLocalActionMaps(customArg);
  console.log(
    JSON.stringify(
      {
        found: result.found,
        filePath: result.filePath,
        profileName: result.parsed.profileName,
        customCount: result.parsed.customCount,
        totalRebindsFound: result.parsed.totalRebindsFound,
        bindings: result.parsed.bindings,
      },
      null,
      2,
    ),
  );
}
