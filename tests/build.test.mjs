import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { buildSite, pages, allPages, publicAssets } from "../scripts/build.mjs";
import { content } from "../scripts/content.mjs";
import { serve } from "../scripts/serve.mjs";

test("public build: metadata, licensing, real destinations, and all internal fragments resolve", async () => {
  await buildSite();
  assert.equal((await readFile("dist/CNAME", "utf8")).trim(), "arnx.dev");
  const files = await readdir("dist", { recursive: true });
  assert(
    !files.some((file) =>
      /\.md$|docs|reference|brandguide|draft|\.env|\.map$|worker/.test(file),
    ),
  );
  assert.deepEqual(
    (await readdir("dist/brand")).sort(),
    [...publicAssets].sort(),
  );
  const sitemap = await readFile("dist/sitemap.xml", "utf8");
  assert.match(
    await readFile("dist/robots.txt", "utf8"),
    /Sitemap: https:\/\/arnx.dev\/sitemap.xml/,
  );
  for (const page of allPages) {
    const html = await readFile(`dist/${page}`, "utf8");
    assert(
      Buffer.from(html).indexOf('<meta charset="UTF-8" />') < 1024,
      `${page}: charset within the first 1024 bytes`,
    );
    assert.equal((html.match(/<h1(?:\s[^>]*)?>/g) || []).length, 1, page);
    assert(
      !/\{\{[A-Z_]+\}\}|\bMIT\b|Private developer pilot|Request a pilot invite|noindex/.test(
        html,
      ),
      page,
    );
    assert(
      html.includes('href="/privacy"') &&
        /href="\.?\/security\.html"/.test(html) &&
        /href="\.?\/license\.html"/.test(html),
      page,
    );
    assert(
      html.includes('name="twitter:card"') &&
        html.includes('property="og:image"'),
      page,
    );
    const canonical = html.match(/rel="canonical" href="([^"]+)"/)[1];
    const title = html.match(/<title>([^<]+)<\/title>/)[1];
    assert(sitemap.includes(`<loc>${canonical}</loc>`), page);
    const schema = JSON.parse(
      html.match(/type="application\/ld\+json">([^<]+)<\/script>/)[1],
    );
    assert.equal(schema.url, canonical);
    assert.equal(schema.name, title);
    assert.equal(schema["@type"], "WebPage");
    assert(!schema.aggregateRating && !schema.offers);
    const measurementId = process.env.GA_MEASUREMENT_ID || "G-MMZS9QVW5F";
    assert.equal(
      [...html.matchAll(/https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=/g)]
        .length,
      1,
      page,
    );
    assert(html.includes(`gtag('config', '${measurementId}')`));
    assert(html.includes("ad_storage: 'denied'"));
    for (const [, href] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^(https?:|mailto:)/.test(href)) continue;
      const target = new URL(href, `https://arnx.dev/${page}`);
      let filename =
        target.pathname === "/" ? "index.html" : target.pathname.slice(1);
      if (pages.includes(`${filename}.html`)) filename += ".html";
      if (filename.endsWith("/")) filename += "index.html";
      const linked = await readFile(`dist/${filename}`, "utf8").catch(() => {
        throw new Error(`${page}: broken ${href}`);
      });
      if (target.hash)
        assert(
          linked.includes(`id="${target.hash.slice(1)}"`),
          `${page}: broken ${href}`,
        );
    }
  }
  assert.equal(
    await readFile("dist/licenses/Apache-2.0.txt", "utf8"),
    await readFile("LICENSE", "utf8"),
  );
  assert.match(
    await readFile("LICENSE", "utf8"),
    /Apache License[\s\S]+Version 2.0, January 2004/,
  );
  assert.equal(
    JSON.parse(await readFile("package.json", "utf8")).license,
    "Apache-2.0",
  );
  assert.equal(
    JSON.parse(await readFile("package-lock.json", "utf8")).packages[""]
      .license,
    "Apache-2.0",
  );
  const overview = await readFile("dist/llms.txt", "utf8");
  const fullText = await readFile("dist/llms-full.txt", "utf8");
  assert.match(
    overview,
    /^# arnx\n\n> arnx reviews GitHub pull requests with executable evidence/,
  );
  for (const page of content) {
    assert(
      sitemap.includes(
        `<loc>${page.canonical}</loc><lastmod>${page.updated}</lastmod>`,
      ),
      page.file,
    );
    assert(fullText.includes(`Source: ${page.canonical}\n`), page.file);
    if (page.kind !== "index")
      assert(overview.includes(`(${page.canonical})`), page.file);
    const html = await readFile(`dist/${page.file}`, "utf8");
    assert(html.includes('"@type":"BreadcrumbList"'), page.file);
    assert.equal(
      html.includes('"@type":"TechArticle"'),
      page.kind === "article",
      page.file,
    );
    assert(html.includes('aria-label="Breadcrumb"'), page.file);
    assert.equal(
      html.includes('<meta property="og:type" content="article" />') &&
        html.includes(
          `<meta property="article:modified_time" content="${page.updated}" />`,
        ),
      page.kind === "article",
      page.file,
    );
  }
  const home = await readFile("dist/index.html", "utf8");
  assert(home.includes('"@type":"Organization"'));
  assert(
    home.includes(
      '"@type":"WebSite","@id":"https://arnx.dev/#website","name":"arnx"',
    ),
  );
  const notFound = await readFile("dist/404.html", "utf8");
  assert(notFound.includes('<meta name="robots" content="noindex" />'));
  assert(!notFound.includes('rel="canonical"'));
  assert(!/(?:href|src)="\.\//.test(notFound), "404 links are root-relative");
  assert(!sitemap.includes("404"));
  assert(home.includes('href="/agents/"'));
  assert(home.includes("Evidence from real repositories"));
  assert(home.includes("https://github.com/arnx-dev/checkout-demo"));
  const quickstart = await readFile("dist/quickstart.html", "utf8");
  assert(
    quickstart.includes('id="install-code">npm install -g @arnx-dev/arnx'),
  );
  assert(
    quickstart.includes("https://github.com/arnx-dev/arnx/releases/latest"),
  );
  assert(quickstart.includes("SHA256SUMS"));
  assert(!quickstart.includes("Public CLI distribution is pending"));
  for (const name of [
    "privacy",
    "security",
    "product",
    "credits",
    "quickstart",
  ]) {
    const content = await readFile(`dist/${name}.html`, "utf8");
    assert(
      content.includes("Tool calls, Docker tests, the before/after check"),
      `${name}: local execution`,
    );
    assert(
      content.includes("then passes them to its model providers"),
      `${name}: Cloud data flow`,
    );
  }
  const credits = await readFile("dist/credits.html", "utf8");
  assert(credits.includes('rel="canonical" href="https://arnx.dev/credits"'));
  assert(credits.includes("<title>Cloud credits: arnx</title>"));
  assert(!sitemap.includes("https://arnx.dev/credits.html"));
  assert(credits.includes('href="/terms"'));
  assert(!/<form\b|<iframe\b/i.test(credits), "credits is informational only");
  assert(
    !/href="[^"]*(?:billing\/topup|checkout\.stripe\.com)/i.test(credits),
    "top-ups must use the user's signed CLI link",
  );
  assert.deepEqual(
    [...credits.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]),
    ["./assets/app.js"],
    "credits uses only the shared application script",
  );
});

test("internal links use the canonical URL of the page they point to", async () => {
  await buildSite();
  const canonicalOf = new Map();
  for (const page of allPages)
    canonicalOf.set(
      page,
      (await readFile(`dist/${page}`, "utf8")).match(
        /rel="canonical" href="([^"]+)"/,
      )[1],
    );
  const wrong = [];
  for (const page of allPages) {
    const html = await readFile(`dist/${page}`, "utf8");
    for (const [, href] of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
      const target = new URL(href, canonicalOf.get(page));
      if (target.origin !== "https://arnx.dev") continue;
      let file =
        target.pathname === "/" ? "index.html" : target.pathname.slice(1);
      if (pages.includes(`${file}.html`)) file += ".html";
      if (file.endsWith("/")) file += "index.html";
      if (!canonicalOf.has(file)) continue;
      if (target.origin + target.pathname !== canonicalOf.get(file))
        wrong.push(`${page}: ${href} (canonical ${canonicalOf.get(file)})`);
    }
  }
  assert.deepEqual([...new Set(wrong)], []);
});

test("extensionless CLI links work and missing pages return 404", async () => {
  const server = serve(0);
  await new Promise((resolve) =>
    server.listening ? resolve() : server.once("listening", resolve),
  );
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const [path, heading] of [
      ["/terms", "Terms of Service"],
      ["/privacy", "Privacy Policy"],
      ["/credits", "arnx Cloud credits"],
      ["/credits.html", "arnx Cloud credits"],
      ["/terms.html", "Terms of Service"],
      ["/agents/", "Your agent finishes a change. arnx tests it."],
      ["/agents", "Your agent finishes a change. arnx tests it."],
    ]) {
      const response = await fetch(base + path);
      assert.equal(response.status, 200, path);
      assert.match(response.headers.get("content-type"), /^text\/html/);
      assert((await response.text()).includes(`<h1>${heading}</h1>`), path);
    }
    const missing = await fetch(`${base}/guides/no-such-page`);
    assert.equal(missing.status, 404);
    assert((await missing.text()).includes("<h1>Page not found.</h1>"));
    assert.equal((await fetch(`${base}/brand/missing.webp`)).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
