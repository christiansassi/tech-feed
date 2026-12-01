<p align="center"><a href="https://christiansassi.github.io/tech-feed/"><img src="site/assets/og.jpg" alt="Tech Feed"></a></p>

# Tech Feed

## Table of contents

- [Introduction](#introduction)
- [News](#news)
- [Models](#models)
- [Conferences](#conferences)

## Introduction

[Tech Feed](https://christiansassi.github.io/tech-feed/) is a website with AI and cybersecurity news, AI model releases and security conferences, built from public sources and updated automatically.

Requires Python 3.13 or newer:

```bash
pip install -r requirements.txt
```

## News

Articles from the last 24 hours. The ones marked **Hot** have the widest impact.

### Output

The site already collects these files automatically.

| File | Content |
| --- | --- |
| [`news/index.json`](https://christiansassi.github.io/tech-feed/news/index.json) | Every source with its status |
| [`news/raw/latest.json`](https://christiansassi.github.io/tech-feed/news/raw/latest.json) | Articles of the last 48 hours: title, date, link, intro |
| [`news/raw/full.json`](https://christiansassi.github.io/tech-feed/news/raw/full.json) | The same articles, with their full text |

### Run

```bash
python -m news.build
```

| Option | Default | Meaning | Example |
| --- | --- | --- | --- |
| `--only` | every source | Comma-separated source slugs | `hacker-news,cisco-talos` |
| `--out` | `_site` | Output folder | `data` |
| `--workers` | `8` | Sources read in parallel | `4` |

### Scrapers

Every source is listed in [`news/sources.py`](news/sources.py). The first argument of each entry is its slug.

## Models

Models released by the AI labs.

### Output

The site already collects these files automatically.

| File | Content |
| --- | --- |
| [`models/index.json`](https://christiansassi.github.io/tech-feed/models/index.json) | Every lab with its status |
| [`models/<slug>/raw/light.json`](https://christiansassi.github.io/tech-feed/models/openai/raw/light.json) | Posts and release notes of the lab: title, date, link |
| [`models/<slug>/raw/medium.json`](https://christiansassi.github.io/tech-feed/models/openai/raw/medium.json) | The same, with an intro |
| [`models/<slug>/raw/full.json`](https://christiansassi.github.io/tech-feed/models/openai/raw/full.json) | The same, with the full text |

### Run

```bash
python -m models.build
```

| Option | Default | Meaning | Example |
| --- | --- | --- | --- |
| `--only` | every lab | Comma-separated lab slugs | `openai,anthropic` |
| `--out` | `_site` | Output folder | `data` |
| `--workers` | `8` | Labs read in parallel | `4` |

### Scrapers

Every lab has its own scraper in [`models/labs/`](models/labs), one folder per lab. The folder name is its slug.

## Conferences

Upcoming security conferences, with dates, place and ticket status.

### Output

The site already collects these files automatically.

| File | Content |
| --- | --- |
| [`conferences/index.json`](https://christiansassi.github.io/tech-feed/conferences/index.json) | Every conference with its status |
| [`conferences/<slug>/raw/page.json`](https://christiansassi.github.io/tech-feed/conferences/defcon/raw/page.json) | Text of the conference page and of its ticket page |

### Run

```bash
python -m conferences.build
```

| Option | Default | Meaning | Example |
| --- | --- | --- | --- |
| `--only` | every conference | Comma-separated conference slugs | `defcon,ccc` |
| `--out` | `_site` | Output folder | `data` |
| `--workers` | `8` | Conferences read in parallel | `4` |

### Scrapers

Every conference is listed in [`conferences/sources.py`](conferences/sources.py). The first argument of each entry is its slug.
