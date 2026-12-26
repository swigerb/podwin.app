(() => {
  const syncThemeLinks = () => {
    const requested = new URLSearchParams(window.location.search).get("scoutTheme");
    if (requested !== "dark" && requested !== "light") return;
    for (const link of document.querySelectorAll("a[href]")) {
      const target = new URL(link.href, window.location.href);
      if (target.origin !== window.location.origin) continue;
      target.searchParams.set("scoutTheme", requested);
      link.href = target.href;
    }
  };
  syncThemeLinks();
  const themeButton = document.querySelector(".theme-toggle");
  if (themeButton) {
    const updateLabel = () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      themeButton.setAttribute("aria-label", themeButton.dataset[next] ?? `Switch to ${next} theme`);
    };
    updateLabel();
    themeButton.hidden = false;
    themeButton.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      const url = new URL(window.location.href);
      url.searchParams.set("scoutTheme", next);
      window.history.replaceState(null, "", url);
      syncThemeLinks();
      updateLabel();
    });
  }

  const copyButtons = [...document.querySelectorAll("[data-copy]")];
  if (window.isSecureContext && navigator.clipboard) {
    for (const copyButton of copyButtons) {
      copyButton.hidden = false;
      copyButton.addEventListener("click", async () => {
        const status = document.getElementById(copyButton.dataset.copyStatus ?? "copy-status");
        try {
          await navigator.clipboard.writeText(document.getElementById(copyButton.dataset.copy).textContent);
          status.textContent = copyButton.dataset.success ?? "Copied to clipboard.";
        } catch (error) {
          console.error("Could not copy the displayed command.", error);
          status.textContent = copyButton.dataset.failure ?? "Copy was blocked by the browser. Select and copy the command manually.";
        }
      });
    }
  }
})();
