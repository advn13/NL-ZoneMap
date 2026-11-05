# GitHub Pages publication

Repository: https://github.com/advn13/NL-ZoneMap

Pages URL: https://advn13.github.io/NL-ZoneMap/

`main` is connected to the public repository and Pages uses the GitHub Actions workflow below.

1. For updates, run `npm test` and inspect `git status --short --untracked-files=all` before committing and pushing to `main`. Do not force-add ignored files.
2. In Settings → Pages, select **GitHub Actions** as the source. The pinned workflow validates source and public data, exercises the site under a subpath, then uploads **only `public/`**. Pull requests validate but cannot deploy. Successful `main` pushes, manual runs on `main`, and the daily schedule can deploy.
3. Use the HTTPS URL returned by the `github-pages` deployment. The standalone canonical/Open Graph URL matches the configured Pages URL. All internal paths are relative.
4. Test that actual URL on desktop/mobile: postcode/town search, office links, media, live-feed CORS, fallback behavior, and `index.html?embed=1`. Local results do not prove production hosting or parent-site embedding works.

The daily job (05:23 UTC) refreshes public office data, addresses, links and directory before deployment. A failed download or test leaves the last successful deployment online. Check Actions failures and re-enable scheduled workflows if GitHub disables them after repository inactivity. No personal access token, Dovida credential, or committed secret is required. Deployment uses GitHub's short-lived token; only the deployment job has Pages write/id-token permissions.

For WordPress, embed the deployed URL with `index.html?embed=1` in an iframe titled `Dovida werkgebieden en lokale vestigingen`, width 100%, border 0, and a height of about 850px desktop/1200px mobile. The parent site's frame policy must permit the actual Pages domain. Configure the parent page's SEO title, description and canonical using its real public URL; iframe metadata is not a substitute. Update the standalone canonical/Open Graph URLs if the Pages address changes.

GitHub source is public too: `.gitignore` is an accident-prevention measure, not access control. Never put secrets into browser assets, generated data, or Git history. The first-commit audit checks the complete publishable file list, public field allowlists, local references, and high-confidence secret patterns. Treat newly added files as requiring review.

Sources: [GitHub Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages), [scheduled workflows](https://docs.github.com/en/actions/using-workflows/events-that-trigger-workflows#schedule).

## Static copy required before deployment

Every successful validation now creates a hash-verified ZIP with `npm run build:static`
and uploads it with screenshots as `finder-v2-static-<commit>` (90-day retention).
Deployment cannot proceed if snapshot creation or upload fails. Download this artifact
from the workflow run before publishing elsewhere. Unzip the inner ZIP, run
`python -m http.server 8000`, and visit `http://localhost:8000/`.

The ZIP freezes office and vacancy data. It includes a source commit and SHA-256
manifest; map tiles, geographic search, fonts, brand images and external destinations
still require internet access. It is a static snapshot, not a fully offline bundle.
The original V1 source remains on `backup/v1-static-2026-11-05` at `9212648`.

On 5 November the prior successful Pages run `41996208794` deployed `be21470` to
`https://advn13.github.io/NL-ZoneMap/`, but anonymous HTTP checks returned 404.
The connected GitHub integration returns HTTP 403 for Pages settings and deployment
metadata. Successful Actions status alone does not establish public availability;
check Settings → Pages with an account that can inspect the hosting configuration.
Do not change repository visibility to fix hosting without an explicit request.
