# offboardfirst

Build a client handoff checklist and a ready-to-edit message in one offline page or from the command line. Choose a website, web app or retainer to get a different set of transfer, billing and support tasks.

The output is an editable project summary and checklist. It is not a legal contract or legal advice. The tool does not inspect accounts, change access or verify any of the tasks for you.

## Start with the offline page

Use Node.js 20 or newer and npm. From a terminal, run

```sh
git clone https://github.com/cior/offboardfirst.git
cd offboardfirst
npm ci
npm run build
node dist/cli.js ui --out offboardfirst.html
```

Open `offboardfirst.html` in a browser. Once generated, the HTML file works by itself, including on a machine without Node.js. No web server is needed.

1. Choose the project type and enter the client and agency names. Optionally add a project name, agreed support terms and contact.
2. Review the 12 checks with the client. Confirm the client has independent access before the agency leaves. Changing the project type clears the checks.
3. Review the Markdown and copy the client message. Download the Markdown to keep the checked items and add owners, dates and open issues.

The page uses no remote assets, analytics, cookies or browser storage. It does not autosave. Reset clears the form and checklist. The browser or operating system may keep clipboard history and downloaded files. Keep secrets and recovery codes out of the form.

## Command line

The examples use the local build. Optionally run `npm link` to use `offboardfirst` in place of `node dist/cli.js`. There is no npm release required.

```sh
node dist/cli.js audit

node dist/cli.js bundle --preset website \
  --client "Acme Bakery" --agency "Northwind Studio" \
  --project "Website redesign" --out handoff.md

node dist/cli.js message --client "Acme Bakery" \
  --agency "Northwind Studio" --project "Website redesign" \
  --warranty "30 days of bug fixes" --contact "Support desk"
```

| Command | Output |
| --- | --- |
| `audit` | Five day-one checks to print or paste into a ticket |
| `bundle` | Markdown checklist, editable support summary and client message |
| `message` | Plain text to review and send yourself |
| `ui --out FILE` | One self-contained HTML builder with no client data |

The `bundle` command requires `--preset website`, `--preset webapp` or `--preset retainer`, plus `--client` and `--agency`. The optional `--project` defaults to the project type. The `message` command requires `--project`, `--client` and `--agency`. Both accept `--warranty` and `--contact`. Omitted terms stay open for confirmation.

Bundle output goes to stdout unless you give `--out FILE`. File exports refuse to overwrite existing files. Use `--help` for syntax. Invalid input or a failed write exits with code 2. Shells can retain command history, so use the offline page if you prefer to keep names off the command line.

## Development

```sh
npm run lint
npm run build
npm test
npm pack --dry-run
```

The CLI and page use the same TypeScript templates. Tests use Node's test runner and jsdom. The runtime has no package dependencies and makes no network requests. Installing development dependencies requires npm registry access or a populated cache.

MIT · See [LICENSE](LICENSE).
