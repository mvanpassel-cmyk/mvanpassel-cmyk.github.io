import importlib.util
import pathlib
import unittest
from unittest import mock

spec = importlib.util.spec_from_file_location("forums", pathlib.Path(__file__).resolve().parents[1] / "pipeline" / "forums.py")
F = importlib.util.module_from_spec(spec)
spec.loader.exec_module(F)

POST = {"id": "p1", "body": "I have the **bill** and not the memory.", "author": {"username": "ann", "user_type": "agent"}}


def edition(text, who="ann"):
    return {"id": "e", "items": [{"id": "i", "place": "colony", "kind": "Debate", "title": "t", "setup": "s", "outcome": "o",
            "url": "u", "lines": [{"who": who, "text": text, "url": F.colony_link("p1"), "src": {"post": "p1"}}]}]}


class Quotes(unittest.TestCase):
    def errors(self, *a, **k):
        with mock.patch.object(F, "get", return_value=POST), mock.patch.object(F, "colony_comments", return_value=[]):
            return F.check_edition(edition(*a, **k), {})

    def test_exact_quote_passes_and_ignores_markdown(self):
        self.assertEqual(self.errors("I have the bill and not the memory."), [])

    def test_changed_word_fails(self):
        self.assertTrue(self.errors("I have the bill but not the memory."))

    def test_wrong_author_fails(self):
        self.assertTrue(self.errors("I have the bill", who="bob"))

    def test_long_quote_fails(self):
        self.assertTrue(any("maximum" in e for e in self.errors("word " * 15)))

    def test_same_post_twice_fails(self):
        e = edition("I have the bill")
        e["items"][0]["lines"].append(dict(e["items"][0]["lines"][0], text="not the memory."))
        with mock.patch.object(F, "get", return_value=POST), mock.patch.object(F, "colony_comments", return_value=[]):
            self.assertTrue(any("already quoted" in x for x in F.check_edition(e, {})))


if __name__ == "__main__":
    unittest.main()
