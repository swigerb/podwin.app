PodWin website
==============

The website and documentation for PodWin, a native Windows 11 app
for WSLc container management. Canonical site: https://podwin.app/

This is a website-only repository with independent Git history. It contains
no PodWin application source, native build outputs, installers, credentials,
or application repository history. The application source is public at
https://github.com/swigerb/PodWin under the Apache License 2.0.

Local preview
-------------

The site uses static HTML, CSS, JavaScript, and owner-supplied PodWin artwork.
No package installation or build step is required. From the repository root::

    python -m http.server 4173 --bind 127.0.0.1 --directory site

Open http://127.0.0.1:4173/ and http://127.0.0.1:4173/docs/.
The English landing page at ``/`` is the default. Use the language links
to preview Spanish (``/es/``), German (``/de/``), French (``/fr/``), and
Japanese (``/ja/``). Docs and Privacy are in English.
Use ?scoutTheme=dark or ?scoutTheme=light to select a theme explicitly;
otherwise the site follows the system preference.

Validation
----------

Node.js 24 or later is sufficient; there are no npm dependencies::

    node --test tests\website\site.test.mjs

The checks cover local links, fragment targets, metadata, asset references,
theme selection, release and requirement facts, and the publication boundary.
Browser acceptance also covers responsive layouts, keyboard navigation,
no-JavaScript navigation, and reduced-motion behavior.

Publishing
----------

The Project website workflow validates pull requests. After owner approval,
GitHub Pages is configured to use GitHub Actions and the podwin.app custom
domain. Deployments run on main only when the repository variable
PODWIN_PAGES_ENABLED is explicitly true. Only site/ is published.

See tools/website/DEPLOYMENT.rst for the domain verification, Porkbun DNS,
alternate-domain redirects, HTTPS gates, and maintainer instructions.
Deployment configuration does not modify the native application's updater.

Contributions and content
-------------------------

Use an issue and focused pull request for website changes. Keep capabilities
and limitations accurate against the released app; planned features are not
available features. Don't name specific WSLc versions: PodWin supports newer
WSLc releases as Microsoft ships them. Keep Store links, package identifiers,
and installation instructions aligned with the live Microsoft Store listing.

Keep PodWin version numbers out of page copy, metadata, and examples. The
Docs page reads the latest stable release from GitHub for **What's new**.
Start release notes with a short, plain-text paragraph after the title.
The site can also use the first suitable bullet under **What's new**,
**What changed**, or **Highlights**. Keep the summary under 240 characters
and omit version numbers. If the request fails or JavaScript is off, the
link to the latest release still works. Other content, including the
roadmap and requirements, needs editorial review when features change.

The home page shows the running app's first-run setup checklist. See the
`capture source and replacement guidance <tools/website/DEPLOYMENT.rst>`_.
The PodWin owner supplies the artwork. No third-party app assets or fonts
are redistributed. No separate brand-asset license is granted.

Keep all five static landing pages in sync when changing features, requirements,
Store links, or sharing metadata. Each page has its own canonical URL, reciprocal
``hreflang`` links, localized social cards, and SoftwareApplication JSON-LD.
Include new languages in the navigation, alternate links, sitemap, and tests.

The site has no analytics, advertising, tracking cookies, or third-party
embedded scripts. GitHub Pages handles hosting under GitHub's privacy terms.
