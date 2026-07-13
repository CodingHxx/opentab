import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const outDir = path.join(root, "out");
const extensionDir = path.join(root, "extension");
const assetsSourceDir = path.join(outDir, "_next");
const assetsTargetDir = path.join(extensionDir, "assets");
const inlineScriptsDir = path.join(assetsTargetDir, "inline");

async function main() {
  await fs.rm(extensionDir, { recursive: true, force: true });
  await fs.mkdir(extensionDir, { recursive: true });
  await fs.mkdir(path.join(extensionDir, "popup"), { recursive: true });

  await copyFile("manifest.json");
  await copyFile("index.html");
  await copyFile("favicon.ico");
  await copyOptionalDir("icons");
  await fs.copyFile(path.join(outDir, "popup", "index.html"), path.join(extensionDir, "popup", "index.html"));
  await fs.cp(assetsSourceDir, assetsTargetDir, { recursive: true });

  await renameIfExists(assetsTargetDir, "_buildManifest.js", "build-manifest.js");
  await renameIfExists(assetsTargetDir, "_clientMiddlewareManifest.js", "client-middleware-manifest.js");
  await renameIfExists(assetsTargetDir, "_ssgManifest.js", "ssg-manifest.js");

  await rewriteAllTextFiles(extensionDir);
  await extractInlineScripts(extensionDir);
}

async function copyFile(name) {
  await fs.copyFile(path.join(outDir, name), path.join(extensionDir, name));
}

async function copyOptionalDir(name) {
  const source = path.join(outDir, name);
  try {
    await fs.access(source);
    await fs.cp(source, path.join(extensionDir, name), { recursive: true });
  } catch {}
}

async function renameIfExists(rootDir, sourceName, targetName) {
  const matches = await findByName(rootDir, sourceName);
  for (const match of matches) {
    await fs.rename(match, path.join(path.dirname(match), targetName));
  }
}

async function findByName(rootDir, targetName) {
  const results = [];
  const entries = await fs.readdir(rootDir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await findByName(fullPath, targetName)));
    } else if (entry.name === targetName) {
      results.push(fullPath);
    }
  }

  return results;
}

async function rewriteTextFile(filePath) {
  let content = await fs.readFile(filePath, "utf8");
  content = content.replaceAll("/_next/", "/assets/");
  content = content.replaceAll("_buildManifest.js", "build-manifest.js");
  content = content.replaceAll("_clientMiddlewareManifest.js", "client-middleware-manifest.js");
  content = content.replaceAll("_ssgManifest.js", "ssg-manifest.js");
  await fs.writeFile(filePath, content, "utf8");
}

async function rewriteAllTextFiles(rootDir) {
  const entries = await fs.readdir(rootDir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(rootDir, entry.name);

    if (entry.isDirectory()) {
      await rewriteAllTextFiles(fullPath);
      continue;
    }

    if (/\.(html|js|css|json|txt)$/i.test(entry.name)) {
      await rewriteTextFile(fullPath);
    }
  }
}

async function extractInlineScripts(rootDir) {
  await fs.mkdir(inlineScriptsDir, { recursive: true });
  await extractInlineScriptsInDir(rootDir);
}

async function extractInlineScriptsInDir(rootDir) {
  const entries = await fs.readdir(rootDir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(rootDir, entry.name);

    if (entry.isDirectory()) {
      await extractInlineScriptsInDir(fullPath);
      continue;
    }

    if (!entry.name.endsWith(".html")) {
      continue;
    }

    await extractInlineScriptsFromHtml(fullPath);
  }
}

async function extractInlineScriptsFromHtml(filePath) {
  let html = await fs.readFile(filePath, "utf8");
  let scriptIndex = 0;
  let mutated = false;
  const pendingWrites = [];

  html = html.replace(/<script([^>]*)>([\s\S]*?)<\/script>/gi, (match, attrs, body) => {
    if (/\bsrc\s*=/i.test(attrs) || body.trim().length === 0) {
      return match;
    }

    mutated = true;
    scriptIndex += 1;

    const relativeName = path
      .relative(extensionDir, filePath)
      .replace(/[\\/]+/g, "-")
      .replace(/[^a-zA-Z0-9._-]/g, "_");
    const scriptFileName = `${relativeName}.inline-${scriptIndex}.js`;
    const scriptFilePath = path.join(inlineScriptsDir, scriptFileName);

    pendingWrites.push(fs.writeFile(scriptFilePath, `${body.trim()}\n`, "utf8"));

    return `<script${attrs} src="/assets/inline/${scriptFileName}"></script>`;
  });

  if (mutated) {
    const polyfillContent = `
(function() {
  const originalReplaceState = window.history.replaceState;
  window.history.replaceState = function(...args) {
    try { return originalReplaceState.apply(this, args); } catch (e) { console.warn('replaceState blocked', e); }
  };
  const originalPushState = window.history.pushState;
  window.history.pushState = function(...args) {
    try { return originalPushState.apply(this, args); } catch (e) { console.warn('pushState blocked', e); }
  };
})();
    `.trim();
    pendingWrites.push(fs.writeFile(path.join(inlineScriptsDir, "history-polyfill.js"), polyfillContent, "utf8"));
    html = html.replace('<head>', '<head><script src="/assets/inline/history-polyfill.js"></script>');
    await Promise.all(pendingWrites);
    await fs.writeFile(filePath, html, "utf8");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
