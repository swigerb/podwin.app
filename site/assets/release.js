(async () => {
  const callout = document.getElementById("whats-new");

  // Prefer the release author's short introduction, not the install or validation sections.
  const releaseSummary = (body) => {
    if (typeof body !== "string") return "";
    const notes = body.trim().replace(/^# [^\n]*\n/, "").trim();
    const intro = notes.split(/\n\s*\n/, 1)[0].trim().replace(/\s+/g, " ");
    const isHighlight = (text) => text.length > 0 && text.length <= 240 &&
      !/^(?:[-+] |Automated |Source commit:)|[<>`*_#]|\]\(|https?:|\d+\.\d+/i.test(text);
    if (isHighlight(intro)) return intro;

    const changes = notes.split(/^## (?:What['’]s new|What changed|Highlights)[ \t]*$/im)[1];
    if (!changes) return "";
    const section = changes.split(/^#/m, 1)[0];
    for (const [, line] of section.matchAll(/^[-*] (.+)$/gm)) {
      const highlight = (line.match(/^\*\*(.+?)\*\*/)?.[1] ?? line).trim();
      if (isHighlight(highlight)) return highlight;
    }
    return "";
  };

  try {
    const response = await fetch("https://api.github.com/repos/swigerb/PodWin/releases/latest", {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
    const { tag_name: tag, draft, prerelease, body } = await response.json();
    if (draft !== false || prerelease !== false || typeof tag !== "string" || !/^v?\d+\.\d+\.\d+$/.test(tag)) {
      throw new Error("Expected a published PodWin release with a stable version tag.");
    }

    const summary = releaseSummary(body);
    callout.querySelector("strong").textContent = `New in ${tag.replace(/^v/, "")}${summary ? ":" : ""}`;
    callout.querySelector("span").textContent = summary;
    callout.querySelector("a").href = `https://github.com/swigerb/PodWin/releases/tag/${tag}`;
  } catch (error) {
    console.warn("Could not load the latest PodWin release. The GitHub release link is still available.", error);
  }
})();
