import re
import urllib.parse
from typing import List, Dict, Any
import requests

class WebSearchService:
    @staticmethod
    def search(query: str, max_results: int = 5) -> List[Dict[str, Any]]:
        """
        Executes a web search query via DuckDuckGo HTML scraping or Wikipedia API fallback.
        Requires zero compiling dependencies.
        """
        results = []
        
        # 1. Try DuckDuckGo HTML Scraping
        try:
            headers = {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
            }
            encoded_query = urllib.parse.quote_plus(query)
            url = f"https://html.duckduckgo.com/html/?q={encoded_query}"
            
            response = requests.get(url, headers=headers, timeout=8)
            if response.status_code == 200:
                html = response.text
                
                # Split html by result containers
                result_blocks = html.split('<div class="result results_links results_links_deep web-result')
                
                # The first item is everything before the first result, discard it
                for block in result_blocks[1:max_results+1]:
                    # Extract link and title
                    # Format: <a class="result__url" href="[url]">
                    # Format: <a class="result__snippet" href="[url]">[body]</a>
                    link_match = re.search(r'class="result__url"\s+href="([^"]+)"', block)
                    title_match = re.search(r'class="result__snippet"[^>]*>([^<]+)</a>', block)
                    snippet_match = re.search(r'class="result__snippet"[^>]*>.*?</a>.*?<td class="result__snippet">([^<]+)</td>', block, re.DOTALL)
                    
                    if not snippet_match:
                        # Fallback parsing for snippet
                        snippet_match = re.search(r'class="result__snippet"[^>]*>(.*?)</a>', block, re.DOTALL)
                    
                    if link_match and title_match:
                        url_val = link_match.group(1)
                        # Clean up redirects if DDG redirects links:
                        # e.g., //duckduckgo.com/l/?uddg=https%3A%2F%2F...
                        if "uddg=" in url_val:
                            parsed_url = urllib.parse.urlparse(url_val)
                            queries = urllib.parse.parse_qs(parsed_url.query)
                            if "uddg" in queries:
                                url_val = queries["uddg"][0]
                                
                        title_val = title_match.group(1).strip()
                        snippet_val = ""
                        if snippet_match:
                            snippet_val = re.sub(r'<[^>]+>', '', snippet_match.group(1)).strip()
                        
                        results.append({
                            "title": title_val,
                            "url": url_val,
                            "text": snippet_val or title_val
                        })
                        
                if results:
                    print(f"Web Search: Successfully retrieved {len(results)} results from DuckDuckGo HTML.")
                    return results
        except Exception as e:
            print(f"DuckDuckGo HTML search failed: {e}. Trying Wikipedia fallback.")

        # 2. Wikipedia REST API Fallback
        try:
            encoded_query = urllib.parse.quote(query)
            wiki_url = f"https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch={encoded_query}&format=json&utf8="
            
            response = requests.get(wiki_url, timeout=5)
            if response.status_code == 200:
                data = response.json()
                search_hits = data.get("query", {}).get("search", [])
                
                for hit in search_hits[:max_results]:
                    title = hit.get("title", "")
                    snippet = hit.get("snippet", "")
                    # Strip html tags from snippet
                    clean_snippet = re.sub(r'<[^>]+>', '', snippet).strip()
                    page_id = hit.get("pageid", "")
                    url = f"https://en.wikipedia.org/?curid={page_id}" if page_id else "https://en.wikipedia.org"
                    
                    results.append({
                        "title": f"Wikipedia: {title}",
                        "url": url,
                        "text": clean_snippet
                    })
                
                if results:
                    print(f"Web Search: Successfully retrieved {len(results)} fallback results from Wikipedia API.")
                    return results
        except Exception as e:
            print(f"Wikipedia search failed: {e}.")

        # 3. Last Fallback: Mock search results
        print("Web Search: Both DuckDuckGo and Wikipedia search failed/offline. Returning mock regulatory items.")
        return [
            {
                "title": "SEC Regulatory Notice 2025-14 (Mock Fallback)",
                "url": "https://www.sec.gov/news/press-release/mock-2025-14",
                "text": "Guidance on liability boundaries, contract disclosures, and strict auditor oversight rules for multi-tenant environments."
            },
            {
                "title": "GDPR Compliance Regulation Art 28 (Mock Fallback)",
                "url": "https://gdpr-info.eu/art-28-gdpr/",
                "text": "Processors must provide sufficient guarantees to implement appropriate technical and organizational measures for isolated data processing."
            }
        ]

web_search = WebSearchService()
