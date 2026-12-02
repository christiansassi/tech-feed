"""Sources for Amazon model releases: the Nova family and the Ergo open-weight models.

The About Amazon AI feed announces each launch, Ergo included. Hugging Face
lists the Ergo weights of Amazon Frontier Model Research. The AWS What's New
search API holds the Nova launches back to the first models in 2024; its pages
are numbered from 0.
"""

from models.common.items import item, newest_first
from models.common.runner import cli
from models.common.sources import api, hf, query_page, rss
from models.common.validation import require_type

AWS_URL = "https://aws.amazon.com"

WHATS_NEW_API = "https://aws.amazon.com/api/dirs/items/search?item.directoryId=whats-new-v2&sort_by=item.additionalFields.postDateTime&sort_order=desc&size=25&item.locale=en_US&q=Amazon%20Nova&q_operator=AND"

def extract_whats_new(content: dict, source_url: str) -> list[dict]:
	"""Map the What's New search response to items, keeping the posts whose headline names Nova.

	Args:
		content (dict): JSON with the posts under ``items``, each with its fields under ``item.additionalFields``.
		source_url (str): API URL (unused).

	Returns:
		list[dict]: One item per Nova post, newest first.
	"""

	require_type("content", content, dict)

	items = []

	for entry in content.get("items") or []:
		fields = (entry.get("item") or {}).get("additionalFields") or {}
		headline = fields.get("headline") or ""

		# The search also matches posts that name Nova only in passing, such as new Bedrock regions.
		if "Nova" not in headline:
			continue

		items.append(item(headline, fields.get("postDateTime"), fields.get("headlineUrl"), fields.get("postBody"), base_url=AWS_URL))

	return newest_first(items)

whats_new_page = query_page(WHATS_NEW_API, "page")

LABEL = "Amazon"

SOURCES = [
	rss("https://www.aboutamazon.com/rss/feed.rss?tag=artificial-intelligence"),
	hf("Amazon-FMR"),
	# The runner asks for pages from 2 on, the API counts from 0.
	api(WHATS_NEW_API, extract_whats_new, next_page=lambda number: whats_new_page(number - 1)),
]

if __name__ == "__main__":
	cli(__file__, LABEL, SOURCES)
