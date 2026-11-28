import io
import json
from pathlib import Path
from seed import seed
import tempfile
import unittest
from wsgiref.util import setup_testing_defaults
from urllib.parse import urlencode

from procurement import application


class PurchaseTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / "orders.db"
        seed(self.db)

    def request(self, actor, path, method="GET", data=None):
        body = urlencode(data or {}).encode()
        status = []
        route, _, query = path.partition("?")
        env = {"REQUEST_METHOD":method, "PATH_INFO":route, "QUERY_STRING":query,
               "REMOTE_USER":actor, "CONTENT_LENGTH":str(len(body)),
               "CONTENT_TYPE":"application/x-www-form-urlencoded","wsgi.input":io.BytesIO(body)}
        setup_testing_defaults(env)
        content = b"".join(application(self.db)(env,lambda code, headers:status.append((int(code[:3]), dict(headers)))))
        return *status[0], content

    def test_query_and_completed_detail(self):
        status, _, body = self.request("lin", "/api/orders?q=整机")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), [{"id":101, "title":"历史整机采购", "status":"approved"}])
        status, _, body = self.request("yan", "/api/orders/101")
        self.assertEqual(json.loads(body)["audit"][-1]["actor"], "chen")

    def test_create_submit_small_purchase(self):
        status, headers, _ = self.request("lin", "/orders", "POST",
            {"title":"打印纸", "supplier":"文具店","amount_cents":8500})
        self.assertEqual(status, 303)
        path = headers["Location"]
        self.assertEqual(self.request("lin", path+"/submit", "POST")[0], 303)
        self.assertEqual(self.request("chen", path+"/approve", "POST")[0], 303)
        self.assertEqual(json.loads(self.request("lin", "/api"+path)[2])["status"], "approved")

    def test_page_and_access(self):
        self.assertIn('href="/orders/101"', self.request("lin", "/")[2].decode())
        self.assertEqual(self.request("unknown", "/api/orders")[0], 403)
        self.assertEqual(self.request("lin", "/orders/999999")[0], 404)


if __name__ == "__main__":
    unittest.main()
