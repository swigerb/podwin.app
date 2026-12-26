import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { runInNewContext } from "node:vm";

const root = fileURLToPath(new URL("../../site/", import.meta.url));
const origin = "https://podwin.app";
const storeUrl = "https://apps.microsoft.com/detail/9P48Q1CXZ8KH";
const locales = { en: "en_US", es: "es_ES", de: "de_DE", fr: "fr_FR", ja: "ja_JP" };
const landingUrls = Object.fromEntries(Object.keys(locales).map((lang) =>
  [lang, lang === "en" ? `${origin}/` : `${origin}/${lang}/`]));
const storeBadgeUrl = (lang) => `https://get.microsoft.com/images/${lang === "en" ? "en-us" : lang}%20dark.svg`;
const storeProtocolUrl = "ms-windows-store://pdp/?productid=9P48Q1CXZ8KH";
const contactLinks = ["support", "info", "security", "privacy"].map((name) => `mailto:${name}@podwin.app`);
const allowedEmailLinks = [...contactLinks, "mailto:brian@mightybs.com"];
const listFiles = async (directory) => {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    files.push(...(entry.isDirectory() ? await listFiles(filename) : [filename]));
  }
  return files;
};
const files = await listFiles(root);
const pages = await Promise.all(files.filter((file) => file.endsWith(".html")).map(async (file) => ({
  file,
  source: await readFile(file, "utf8"),
  url: new URL(path.relative(root, file).split(path.sep).join("/").replace(/index\.html$/, ""), `${origin}/`),
})));

test("the published directory contains only intentional static website files", () => {
  const extensions = new Set([".html", ".css", ".js", ".png", ".ico", ".webmanifest", ".txt", ".xml"]);
  for (const file of files) {
    assert.ok(extensions.has(path.extname(file)) || path.basename(file) === ".nojekyll", file);
    assert.doesNotMatch(path.relative(root, file), /(?:^|[/\\])(?:\.git|\.squad|node_modules|src|artifacts)(?:[/\\]|$)/);
  }
});

test("the public repository remains website-only", async () => {
  const entries = await readdir(new URL("../../", import.meta.url));
  for (const privatePath of [
    "src", ".squad", ".mcp.json", ".vscode", "PodWin.slnx",
    "global.json", "NuGet.Config", "Directory.Build.props", "Directory.Packages.props",
  ]) {
    assert.ok(!entries.includes(privatePath), `Application content must not be published: ${privatePath}`);
  }
  const readme = await readFile(new URL("../../README.rst", import.meta.url), "utf8");
  assert.match(readme, /^PodWin website/);
  assert.match(readme, /independent Git history/);
});

for (const page of pages) {
  const name = path.relative(root, page.file);
  const lang = Object.keys(landingUrls).find((key) => landingUrls[key] === page.url.href) ?? "en";
  test(`${name}: semantic landmarks, metadata, image descriptions, and unique IDs`, () => {
    assert.match(page.source, /<!doctype html>/i);
    assert.ok(page.source.includes(`<html lang="${lang}"`));
    assert.match(page.source, /<meta name="viewport"/);
    assert.equal((page.source.match(/<h1(?:\s|>)/g) ?? []).length, 1);
    assert.equal((page.source.match(/<main(?:\s|>)/g) ?? []).length, 1);
    assert.match(page.source, /class="skip-link" href="#main"/);
    const ids = [...page.source.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(ids).size, ids.length, `${name}: duplicate IDs`);
    for (const image of page.source.matchAll(/<img\b[^>]*>/g)) {
      assert.match(image[0], /\balt="[^"]*"/);
      assert.match(image[0], /\bwidth="\d+"/);
      if (!image[0].includes(`src="${storeBadgeUrl(lang)}"`)) {
        assert.match(image[0], /\bheight="\d+"/);
      }
    }
    if (name !== "404.html") {
      assert.match(page.source, /<meta name="description" content="[^"]+"/);
      assert.ok(page.source.includes(`<link rel="canonical" href="${page.url.href}">`));
      assert.match(page.source, /property="og:image" content="https:\/\/podwin\.app\/assets\/podwin-banner\.png"/);
    }
  });

  test(`${name}: every local link, asset, and fragment resolves`, async () => {
    for (const match of page.source.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
      const target = new URL(match[1], page.url);
      if (target.protocol === "mailto:") {
        assert.ok(match[0].startsWith("href=") && allowedEmailLinks.includes(match[1]), `Unexpected email link: ${match[0]}`);
        continue;
      }
      if (target.protocol === "ms-windows-store:") {
        assert.equal(match[1], storeProtocolUrl);
        continue;
      }
      if (target.origin !== origin) {
        assert.equal(target.protocol, "https:", `Unexpected external URL: ${target.href}`);
        continue;
      }
      const filename = path.join(root, decodeURIComponent(target.pathname));
      const resolved = target.pathname.endsWith("/") ? path.join(filename, "index.html") : filename;
      assert.ok((await stat(resolved)).isFile(), `${name}: ${match[1]}`);
      if (target.hash) {
        const source = await readFile(resolved, "utf8");
        assert.ok(source.includes(`id="${decodeURIComponent(target.hash.slice(1))}"`), `${name}: missing ${match[1]}`);
      }
    }
  });

  test(`${name}: no third-party embeds, tracking, or premature distribution claims`, () => {
    const remoteImages = [...page.source.matchAll(/<img\b[^>]*src="([^"]+)"[^>]*>/gi)].filter((match) => match[1].startsWith("https:"));
    for (const image of remoteImages) {
      assert.equal(image[1], storeBadgeUrl(lang), `${name}: unexpected remote image`);
      assert.match(image[0], lang === "en" ? /alt="Get it from Microsoft"/ : /alt="[^"]*Microsoft Store[^"]*"/);
    }
    assert.doesNotMatch(page.source, /<script\b[^>]*src="https?:/i);
    assert.doesNotMatch(page.source, /<iframe\b|<a\b[^>]*\sdownload(?:=|\s|>)/i);
    assert.doesNotMatch(page.source, /MIT[- ]licensed|<a\b[^>]*>[^<]*(?:Download (?:now|PodWin)|Get it from Microsoft)|fully compatible/i);
    assert.doesNotMatch(page.source, /on(?:click|load|error)=/i);
  });

  test(`${name}: static content does not pin PodWin or WSLc releases`, () => {
    // Exclude four-part IP addresses and Windows build numbers.
    assert.doesNotMatch(page.source, /(?<!\.)\bv?\d+\.\d+\.\d+\b(?!\.\d)/i);
    const pinnedRuntime = /\bWSLc\s+(?:(?:client|runtime|version)\s+)*v?\d+\.\d+/i;
    assert.doesNotMatch(page.source, pinnedRuntime);
    assert.doesNotMatch(page.source.replace(/<[^>]+>/g, " "), pinnedRuntime);
  });
}

test("landing pages link to every language in markup and navigation without JavaScript", () => {
  for (const [lang, href] of Object.entries(landingUrls)) {
    const page = pages.find(({ url }) => url.href === href);
    assert.ok(page, `Missing ${href}`);
    const alternates = [...page.source.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)];
    assert.equal(alternates.length, Object.keys(locales).length + 1);
    assert.deepEqual(Object.fromEntries(alternates.map(([, key, url]) => [key, url])),
      { ...landingUrls, "x-default": landingUrls.en });
    const nav = page.source.match(/<nav class="container languages"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
    assert.ok(nav, href);
    const links = [...nav.matchAll(/<a lang="([^"]+)" href="([^"]+)"([^>]*)>[^<]+<\/a>/g)];
    assert.deepEqual(Object.fromEntries(links.map(([, key, link]) => [key, new URL(link, href).href])), landingUrls);
    assert.deepEqual(links.filter((link) => link[3].includes('aria-current="page"')).map((link) => link[1]), [lang]);
    const body = page.source.split("<body>")[1];
    for (const fact of ["Windows 11 24H2", "26100", "x64", "Arm64", "Microsoft WSLc", "Apache License 2.0",
      "MightyB.PodWin", "winget install --id 9P48Q1CXZ8KH --source msstore", storeProtocolUrl]) {
      assert.ok(body.includes(fact), `${href}: missing ${fact}`);
    }
    assert.equal(body.split(`href="${storeUrl}"`).length - 1, 3);
    assert.equal(body.split(`src="${storeBadgeUrl(lang)}"`).length - 1, 2);
    if (lang !== "en") {
      assert.match(body, /class="theme-toggle"[^>]+data-light="[^"]+" data-dark="[^"]+"/);
      assert.match(body, /data-copy="winget-command"[^>]+data-success="[^"]+" data-failure="[^"]+"/);
    }
  }
});

test("localized social cards and SoftwareApplication data describe the same app and Store listing", async () => {
  const banner = await readFile(path.join(root, "assets", "podwin-banner.png"));
  const titles = new Set();
  const descriptions = new Set();
  for (const [lang, href] of Object.entries(landingUrls)) {
    const { source } = pages.find(({ url }) => url.href === href);
    const meta = Object.fromEntries([...source.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]+)"/g)]
      .map(([, key, value]) => [key, value]));
    assert.equal(meta["og:locale"], locales[lang]);
    assert.equal(meta["og:url"], href);
    assert.equal(meta["og:site_name"], "PodWin");
    assert.equal(meta["og:title"], source.match(/<title>([^<]+)<\/title>/)[1]);
    assert.equal(meta["og:image:width"], String(banner.readUInt32BE(16)));
    assert.equal(meta["og:image:height"], String(banner.readUInt32BE(20)));
    assert.equal(meta["twitter:card"], "summary_large_image");
    for (const field of ["title", "description", "image", "image:alt"]) {
      assert.ok(meta[`og:${field}`], `${href}: missing og:${field}`);
      assert.equal(meta[`twitter:${field}`], meta[`og:${field}`]);
    }
    titles.add(meta["og:title"]);
    descriptions.add(meta["og:description"]);
    const app = JSON.parse(source.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(app["@context"], "https://schema.org");
    assert.equal(app["@type"], "SoftwareApplication");
    assert.equal(app.name, "PodWin");
    assert.equal(app.url, href);
    assert.equal(app.description, meta["og:description"]);
    assert.equal(app.image, meta["og:image"]);
    assert.match(app.operatingSystem, /Windows 11 24H2/);
    assert.equal(app.softwareRequirements, "Microsoft WSLc");
    assert.equal(app.identifier, "MightyB.PodWin");
    assert.equal(app.publisher.name, "MightyB");
    assert.equal(app.sameAs, "https://github.com/swigerb/podwin");
    assert.equal(app.downloadUrl, storeUrl);
    assert.deepEqual(app.offers, { "@type": "Offer", price: 0, priceCurrency: "USD", url: storeUrl });
  }
  assert.equal(titles.size, Object.keys(locales).length);
  assert.equal(descriptions.size, Object.keys(locales).length);
});

test("manifest icons and sitemap use the intended domain and real assets", async () => {
  const manifest = JSON.parse(await readFile(path.join(root, "site.webmanifest"), "utf8"));
  assert.equal(manifest.display, "browser");
  for (const icon of manifest.icons) assert.ok((await stat(path.join(root, icon.src))).isFile());
  const sitemap = await readFile(path.join(root, "sitemap.xml"), "utf8");
  const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  assert.deepEqual(locations.sort(), [...Object.values(landingUrls), `${origin}/docs/`, `${origin}/privacy/`].sort());
  assert.match(await readFile(path.join(root, "robots.txt"), "utf8"), /Sitemap: https:\/\/podwin\.app\/sitemap\.xml/);
});

test("the first-run preview links to the full-size local screenshot and uses its actual dimensions", async () => {
  const home = await readFile(path.join(root, "index.html"), "utf8");
  const preview = home.match(/<figure class="preview-frame app-screenshot">([\s\S]*?)<\/figure>/)?.[1];
  assert.ok(preview, "Missing app preview");
  const image = preview.match(/<img\b[^>]*src="(assets\/[^"]+\.png)"[^>]*>/);
  assert.ok(image, "Missing local screenshot");
  assert.match(image[0], /alt="[^"]*Set up PodWin[^"]*"/i);
  assert.ok(preview.includes(`href="${image[1]}"`));
  const png = await readFile(path.join(root, image[1]));
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.ok(image[0].includes(`width="${png.readUInt32BE(16)}"`));
  assert.ok(image[0].includes(`height="${png.readUInt32BE(20)}"`));
  assert.doesNotMatch(home, /Interactive illustration with sample data/);
});

test("the pages disclose availability, requirements, and open-source facts", async () => {
  const home = await readFile(path.join(root, "index.html"), "utf8");
  const docs = await readFile(path.join(root, "docs", "index.html"), "utf8");
  assert.match(home, /<h2 id="faq-title">What do I need to run it\?<\/h2>/);
  assert.match(home, /Available from the Microsoft Store/);
  assert.match(home, /9P48Q1CXZ8KH/);
  assert.match(home, /open source under the Apache License 2\.0/);
  assert.match(home, /href="https:\/\/github\.com\/swigerb\/PodWin"/);
  assert.match(home, /Windows 11 24H2 \(build 26100\) or later on x64 or Arm64/);
  for (const page of [home, docs]) {
    assert.match(page, /Apache License 2\.0/);
    assert.doesNotMatch(page, /PodWin 1\.0\b|PODWIN 1\.0\b|repository is currently private|source repository remains private|Windows 11 22H2 or later, x64|license has not been selected|Foundation preview|No public installer|No public Store listing/i);
  }
  assert.match(docs, /does not load or run Compose files/);
  assert.match(docs, /Microsoft Store/);
  assert.match(docs, /9P48Q1CXZ8KH/);
  assert.match(docs, /Windows 11 24H2 \(build 26100\) or later/);
  assert.match(docs, /x64 or Arm64/);
  assert.match(docs, /Microsoft WSLc, installed separately/);
  assert.match(docs, /does not block newer versions/);
  assert.match(docs, /Store package uses MSIX/);
  assert.match(docs, /unsigned Direct \(Velopack\) Setup and Portable builds/);
  assert.match(docs, /net11\.0-windows10\.0\.26100\.0/);
});

const latestRelease = "https://github.com/swigerb/PodWin/releases/latest";
const renderRelease = async (release, status = 200) => {
  const script = await readFile(path.join(root, "assets", "release.js"), "utf8");
  const fields = { strong: { textContent: "What's new" }, span: { textContent: "" }, a: { href: latestRelease } };
  const warnings = [];
  await runInNewContext(script, {
    AbortSignal,
    console: { warn: (message) => warnings.push(message) },
    document: { getElementById: () => ({ querySelector: (selector) => fields[selector] }) },
    fetch: async (url, options) => {
      assert.equal(url, "https://api.github.com/repos/swigerb/PodWin/releases/latest");
      assert.equal(options.credentials, "omit");
      assert.equal(options.referrerPolicy, "no-referrer");
      return { ok: status === 200, status, json: async () => release };
    },
  });
  return { title: fields.strong.textContent, summary: fields.span.textContent, href: fields.a.href, warnings };
};

test("only Docs loads the latest stable release, with a working link even without JavaScript", async () => {
  for (const { source, url } of pages) {
    assert.equal(source.includes("assets/release.js"), url.pathname === "/docs/");
    if (url.pathname === "/docs/") {
      const callout = source.match(/<div class="callout" id="whats-new">([\s\S]*?)<\/div>/)?.[1];
      assert.ok(callout?.includes(`href="${latestRelease}"`));
    }
  }
  const release = {
    draft: false, prerelease: false, tag_name: "v1.6.0",
    body: "# PodWin 1.6.0\r\n\r\nBetter logs and\r\nkeyboard navigation.\r\n\r\n## Get PodWin\r\nInstall instructions.",
  };
  assert.deepEqual(await renderRelease(release), {
    title: "New in 1.6.0:", summary: "Better logs and keyboard navigation.",
    href: "https://github.com/swigerb/PodWin/releases/tag/v1.6.0", warnings: [],
  });
});

test("Docs picks a concise highlight without exposing markup, runtime pins, or install instructions", async () => {
  const release = {
    draft: false, prerelease: false, tag_name: "2.0.0",
    body: "## What's new\n- WSLc 3.1.0 compatibility\n- <img src=x>\n- **Faster startup.** Details.\n\n## Get PodWin\n- Install now.",
  };
  const result = await renderRelease(release);
  assert.equal(result.title, "New in 2.0.0:");
  assert.equal(result.summary, "Faster startup.");
  assert.equal(result.href, "https://github.com/swigerb/PodWin/releases/tag/2.0.0");
  const noSummary = await renderRelease({ ...release, body: "## Get PodWin\n- Install now." });
  assert.equal(noSummary.title, "New in 2.0.0");
  assert.equal(noSummary.summary, "");
});

test("Docs retains the version-free link when GitHub limits requests or returns an invalid release", async () => {
  const release = { draft: false, prerelease: false, tag_name: "v2.0.0" };
  for (const [data, status] of [
    [null, 403], [{ ...release, draft: true }], [{ ...release, prerelease: true }],
    [{ ...release, tag_name: "v2.0.0-beta" }], [{ ...release, tag_name: "../other" }],
  ]) {
    const result = await renderRelease(data, status);
    assert.equal(result.title, "What's new");
    assert.equal(result.summary, "");
    assert.equal(result.href, latestRelease);
    assert.equal(result.warnings.length, 1);
  }
});

test("the Store call to action, WinGet command, and publisher attribution are complete", async () => {
  const home = await readFile(path.join(root, "index.html"), "utf8");
  assert.match(home, /data-copy="winget-command"/);
  assert.match(home, /Store package identity: <code>MightyB\.PodWin<\/code>/);
  assert.match(home, /Published on the Microsoft Store under MightyB by Brian Swiger \(mightybs\.com\)/);
  assert.doesNotMatch(home, /Docker Engine|Docker Desktop|Docker API|Kubernetes|full Docker Compose/i);
});

test("the privacy policy page covers the distribution facts and is linked locally", async () => {
  const privacy = await readFile(path.join(root, "privacy", "index.html"), "utf8");
  const home = await readFile(path.join(root, "index.html"), "utf8");
  const docs = await readFile(path.join(root, "docs", "index.html"), "utf8");
  assert.match(privacy, /Last updated: December 25, 2026/);
  assert.match(privacy, /PodWin is published on the Microsoft Store under the MightyB handle by Brian Swiger \(mightybs\.com\)/);
  assert.match(privacy, /support@podwin\.app/);
  assert.match(privacy, /usage analytics, advertising, behavioral tracking, or remote crash reporting/);
  assert.match(privacy, /Direct build/);
  assert.match(privacy, /Microsoft Store-managed updates|Store-managed updates/);
  assert.match(privacy, /Start at sign-in/);
  assert.match(privacy, /Microsoft Privacy Statement/);
  assert.match(privacy, /%USERPROFILE%\\\.podwin\\PodWin\.Sessions\.Store/);
  assert.match(privacy, /%USERPROFILE%\\\.podwin\\PodWin\.Sandboxes\.Store/);
  assert.match(privacy, /%LOCALAPPDATA%\\PodWin\.Sessions\.Direct/);
  assert.match(privacy, /%LOCALAPPDATA%\\PodWin\.Sandboxes\.Direct/);
  assert.doesNotMatch(privacy, /Store build (?:doesn&apos;t|doesn't) create PodWin-owned sessions/);
  assert.match(privacy, /Agent Sandboxes are available in both the Direct and Store builds/);
  assert.match(privacy, /sandbox containers run with networking disabled/);
  assert.match(privacy, /local named pipe secured to the current Windows account/);
  assert.match(privacy, /podwin-mcp\.exe/);
  assert.match(privacy, /PodWin\.McpServer\.exe/);
  assert.match(privacy, /Neither the listener nor the sidecar opens a network listener/);
  assert.match(privacy, /image reference to the chosen public registry only after consent/);
  assert.match(privacy, /private registry credentials/);
  assert.match(privacy, /ExcludeProfileDirs/);
  assert.match(privacy, /run-presets\.json/);
  assert.match(privacy, /leaves out values marked as hidden unless you choose to save them/);
  assert.match(privacy, /%USERPROFILE%\\\.podwin\\PodWin\.RunFiles\.Store/);
  assert.match(privacy, /only the TCP ports that you choose, each bound to <code>127\.0\.0\.1<\/code> only/);
  assert.doesNotMatch(privacy, /at most one TCP port|On supported x64 PCs/);
  assert.match(privacy, /href="\.\.\/docs\/#remove-retained-data"/);
  assert.match(home, /href="privacy\/">Privacy/);
  assert.match(home, /href="privacy\/#support"/);
  assert.match(docs, /href="\.\.\/privacy\/">Privacy/);
});

test("the privacy and support content states the local-only and consent contracts", async () => {
  const privacy = await readFile(path.join(root, "privacy", "index.html"), "utf8");
  assert.match(privacy, /PodWin has zero app telemetry/);
  assert.match(privacy, /local, redacted, size-bounded diagnostics/);
  assert.match(privacy, /LocalFolder\\logs/);
  assert.match(privacy, /WSLc registrations can remain/);
  assert.match(privacy, /Diagnostic files remain on your device and are never uploaded/);
  assert.match(privacy, /explicitly confirmed as Running/);
  assert.match(privacy, /explicit consent before it creates, terminates, or otherwise mutates session state/);
  assert.match(privacy, /local MCP server is opt-in and its listener is off by default/);
  assert.match(privacy, /An agent's MCP request cannot start this removal/);
  const registry = privacy.match(/<p id="registry-requests">[\s\S]*?Downloading an image needs your confirmation\./)?.[0];
  assert.ok(registry, "Missing public registry requests");
  assert.match(registry, /only when you ask it to look up an image/);
  for (const host of ["mcr.microsoft.com", "hub.docker.com", "auth.docker.io", "registry-1.docker.io", "quay.io"]) {
    assert.ok(registry.includes(`<code>${host}</code>`), `Missing registry host: ${host}`);
  }
  assert.match(registry, /PodWin gives it only to <code>registry-1\.docker\.io<\/code>/);
  assert.match(registry, /PodWin follows no redirect, never repeats a request on its own, and logs or saves neither your search text nor results/);
  const support = privacy.match(/<section id="support">([\s\S]*?)<\/section>/)?.[1];
  assert.ok(support, "Missing support section");
  assert.match(support, /href="\.\.\/docs\/#requirements"/);
  assert.match(support, /href="\.\.\/docs\/#troubleshooting"/);
  assert.match(support, /Windows 11 24H2 or later on x64 or Arm64 with Microsoft WSLc installed separately/);
  assert.match(support, /href="mailto:support@podwin\.app"/);
  assert.match(support, /href="mailto:brian@mightybs\.com"/);
  assert.match(support, /%PROGRAMFILES%\\WSL\\wslc\.exe/);
  assert.match(support, /does not search other locations or install, update, or elevate WSLc/);
  assert.match(support, /Discovery found no existing sessions; it does not create one/);
  assert.match(support, /A timeout, canceled read, or other error is not an empty inventory/);
  assert.match(support, /does not require deleting environment disks, running <code>wsl --shutdown<\/code>, or changing WSL configuration/);
  assert.match(support, /href="https:\/\/github\.com\/swigerb\/podwin\.app\/issues"/);
  assert.match(support, /href="https:\/\/github\.com\/swigerb\/PodWin\/issues"/);
});

test("retained-data removal instructions cover both channels and registration guards", async () => {
  const docs = await readFile(path.join(root, "docs", "index.html"), "utf8");
  const section = docs.match(/<section id="remove-retained-data">([\s\S]*?)<\/section>/)?.[1];
  assert.ok(section, "Missing retained-data removal section");
  assert.match(section, /<h2>Remove retained PodWin data<\/h2>/);
  assert.match(section, /PodWin/);
  assert.match(section, /PodWinStore/);
  assert.match(section, /%LOCALAPPDATA%\\PodWin\.Sessions\.Direct/);
  assert.match(section, /%USERPROFILE%\\\.podwin\\PodWin\.Sessions\.Store/);
  assert.match(section, /%LOCALAPPDATA%\\PodWin\.Sandboxes\.Direct\\&lt;32-hex ID&gt;/);
  assert.match(section, /%USERPROFILE%\\\.podwin\\PodWin\.Sandboxes\.Store\\&lt;32-hex ID&gt;/);
  assert.equal((section.match(/read-only WSLc session list/g) ?? []).length, 4);
  assert.match(section, /do not remove any files/);
  assert.match(section, /Never remove the whole <code>\.podwin<\/code> directory or another session's directory/);
  assert.match(section, /<h3>Repair retained storage access<\/h3>/);
  assert.match(section, /storage\\storage\.vhdx/);
  assert.match(section, /owner-v2\.json/);
});

test("Pages deploys only the static directory after an explicit enablement gate", async () => {
  const workflow = await readFile(new URL("../../.github/workflows/pages.yml", import.meta.url), "utf8");
  assert.match(workflow, /vars\.PODWIN_PAGES_ENABLED == 'true'/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /github\.event_name != 'pull_request'/);
  assert.match(workflow, /path: site\b/);
  assert.match(workflow, /needs: validate/);
  assert.doesNotMatch(workflow, /enablement:\s*true|secrets\./);
});

test("visitors can find and use all four project contacts without JavaScript", async () => {
  const home = await readFile(path.join(root, "index.html"), "utf8");
  const docs = await readFile(path.join(root, "docs", "index.html"), "utf8");
  assert.match(home, /href="docs\/#contact">Contact PodWin<\/a>/);
  const section = docs.match(/<section id="contact">([\s\S]*?)<\/section>/)?.[1];
  assert.ok(section, "Missing contact section");
  for (const href of contactLinks) {
    assert.ok(section.includes(`<a href="${href}">${href.slice("mailto:".length)}</a>`), href);
  }
});

test("theme bootstrap honors valid overrides and otherwise follows the system", async () => {
  const script = await readFile(path.join(root, "assets", "theme.js"), "utf8");
  for (const [search, prefersDark, expected] of [
    ["", true, "dark"], ["", false, "light"],
    ["?scoutTheme=light", true, "light"], ["?scoutTheme=dark", false, "dark"],
    ["?scoutTheme=invalid", true, "dark"], ["?scoutTheme=invalid", false, "light"],
  ]) {
    const document = { documentElement: { dataset: {} } };
    runInNewContext(script, {
      document,
      URLSearchParams,
      window: { location: { search }, matchMedia: () => ({ matches: prefersDark }) },
    });
    assert.equal(document.documentElement.dataset.theme, expected);
  }
});

test("the WinGet control copies the displayed command or explains how to copy it manually", async () => {
  const script = await readFile(path.join(root, "assets", "site.js"), "utf8");
  const button = {
    hidden: true,
    dataset: { copy: "winget-command" },
    handlers: {},
    addEventListener(type, handler) { this.handlers[type] = handler; },
  };
  const command = { textContent: "winget install --id 9P48Q1CXZ8KH --source msstore" };
  const status = { textContent: "" };
  let copied = "";
  const clipboard = { writeText: async (value) => { copied = value; } };
  const errors = [];
  const document = {
    querySelectorAll(selector) {
      if (selector === "[data-copy]") return [button];
      return [];
    },
    querySelector() { return null; },
    getElementById(id) { return id === "winget-command" ? command : status; },
  };
  runInNewContext(script, {
    console: { error: (message, error) => errors.push(error) },
    document,
    navigator: { clipboard },
    URL,
    URLSearchParams,
    window: { isSecureContext: true, location: { href: origin, search: "" } },
  });
  assert.equal(button.hidden, false);
  await button.handlers.click();
  assert.equal(copied, command.textContent);
  assert.equal(status.textContent, "Copied to clipboard.");

  const denied = new Error("Clipboard access denied");
  clipboard.writeText = async () => { throw denied; };
  await button.handlers.click();
  assert.deepEqual(errors, [denied]);
  assert.match(status.textContent, /Select and copy the command manually/);

  button.dataset.failure = "Copie bloquée.";
  button.dataset.success = "Commande copiée.";
  await button.handlers.click();
  assert.equal(status.textContent, button.dataset.failure);
  clipboard.writeText = async (value) => { copied = value; };
  await button.handlers.click();
  assert.equal(status.textContent, button.dataset.success);
});
