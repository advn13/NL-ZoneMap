# GitHub Pages publication

The repository is prepared locally. No remote has been created and nothing has been published.

1. Create a public GitHub repository with `main` as its default branch and connect this checkout. Before the first commit, run `npm test` and inspect `git status --short --untracked-files=all`. Do not force-add ignored files.
2. In Settings → Pages, select **GitHub Actions** as the source. The pinned workflow validates source and public data, exercises the site under a subpath, then uploads **only `public/`**. Pull requests validate but cannot deploy. Successful `main` pushes, manual runs on `main`, and the daily schedule can deploy.
3. Use the HTTPS URL returned by the `github-pages` deployment. No production account, hostname, or repository name is assumed in source. All internal paths are relative.
4. Test that actual URL on desktop/mobile: postcode/town search, office links, media, live-feed CORS, fallback behavior, and `index.html?embed=1`. Local results do not prove production hosting or parent-site embedding works.

The daily job (05:23 UTC) refreshes public office data, addresses, links and directory before deployment. A failed download or test leaves the last successful deployment online. Check Actions failures and re-enable scheduled workflows if GitHub disables them after repository inactivity. No personal access token, Dovida credential, or committed secret is required. Deployment uses GitHub's short-lived token; only the deployment job has Pages write/id-token permissions.

For WordPress, embed the deployed URL with `index.html?embed=1` in an iframe titled `Dovida werkgebieden en lokale vestigingen`, width 100%, border 0, and a height of about 850px desktop/1200px mobile. The parent site's frame policy must permit the actual Pages domain. Configure the parent page's SEO title, description and canonical using its real public URL; iframe metadata is not a substitute. For standalone use, set canonical/Open Graph URLs only after the final URL is known.

GitHub source is public too: `.gitignore` is an accident-prevention measure, not access control. Never put secrets into browser assets, generated data, or Git history. The first-commit audit checks the complete publishable file list, public field allowlists, local references, and high-confidence secret patterns. Treat newly added files as requiring review.

Sources: [GitHub Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages), [scheduled workflows](https://docs.github.com/en/actions/using-workflows/events-that-trigger-workflows#schedule).
