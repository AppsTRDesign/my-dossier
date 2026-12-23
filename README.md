# AI has a file on you. Read it.

**English** · [Türkçe](README.tr.md)

Your coding agent keeps a log of what you told it, the files it opened and the commands it ran. ChatGPT keeps your chats. `my-dossier` turns them into a classified file about you.

```
npx my-dossier
```

![Example report with invented data](docs/demo.png)

## What is in your file

- **What it saw:** passwords, API keys and email addresses, always masked
- **Where it went:** files opened outside your project, websites it contacted
- **What it can tell about you:** when you are awake, how often you say it still does not work, how often you swear
- **What it claimed:** each "all tests pass" that the log does not back up
- **A share card** that holds numbers only

![Share card with invented data](docs/card.png)

It reads Claude Code and Codex logs, including those from before you installed it.

## ChatGPT

1. In ChatGPT, open **Settings > Data controls > Export data** and confirm. The link [can take up to 7 days to arrive and works for 24 hours](https://help.openai.com/en/articles/7260999-how-can-i-export-my-data-from-chatgpt).
2. Pass the zip file. You do not need to unpack it.

```
npx my-dossier chatgpt-export.zip
```

Your file then also shows the private matters you brought up (health, love, money, law, work, faith), the phone, card, IBAN and ID numbers you typed, and the note ChatGPT carries about you if your export contains one. Topics are found by matching words, so treat the numbers as a hint. Deleted chats are not in the export.

## Privacy

- It runs on your computer and has no network code and no dependencies. A test cuts the network and runs the whole command.
- Passwords and keys are never written to the report, not even in part.
- The report itself is private: it names your projects, quotes short messages and lists private topics. It is saved to `~/my-dossier/dossier.html`. Share the card, not the page.

## What it cannot tell you

The file shows what passed through the sessions logged on this computer. It does not show what a company stored, kept or deleted. Pattern matching can miss a secret or flag a harmless one. If a key is listed, replace it at the service it belongs to.

A "tests pass" claim is only marked when the session has no check at all, the last check failed, or code was edited after it. If another agent or tool was involved, it is counted as not checkable.

## Options

| Option | Meaning |
|---|---|
| `--lang en\|tr` | Language of the report |
| `--out <file>` | Where to save it |
| `--no-open` | Do not open the browser |

Needs Node.js 20 or newer. Run the tests with `npm test`.

MIT license
