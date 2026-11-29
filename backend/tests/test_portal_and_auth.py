"""
Logins, roles and the website endpoints (/portal), on a throwaway in-memory database
filled with the demo data (the same set the website shows).

Covers: login with password, token checks, role checks (shipper / transporter / admin),
OTP hidden from transporters, booking a truck share with the engine's cost split,
KYC blocking and approval, pool status rules, proof of delivery (OTP + signature/photo),
ratings once per shipment, disputes, tracking events, analytics and notifications.
"""
import asyncio
import unittest

from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app

API = "/api/v1"
client = TestClient(app)  # not a context manager, so startup (table creation, seeding) is skipped
PW = settings.DEMO_PASSWORD

try:
    import aiosqlite  # noqa: F401
    HAVE_SQLITE = True
except ImportError:
    HAVE_SQLITE = False

SHIPPER = "shipper@peenya.com"          # Ramesh, verified, owns shipments 1, 2, 4, ...
SHIPPER2 = "shipper.surat@texfab.in"     # Hardik
UNVERIFIED = "shipper.unverified@delhi.in"
TRANSPORTER = "driver@nanjundeshwara.in"  # owns trucks 1, 2, 5
TRANSPORTER2 = "transporter@gujaratfreight.com"
ADMIN = "admin@poolship.in"

NEW_SHIPMENT = {
    "title": "Gear blanks", "goods_type": "Hardware", "weight_kg": 300, "volume_cbm": 1.0,
    "length_cm": 100, "width_cm": 100, "height_cm": 100,
    "origin_address": "Peenya, Bangalore", "origin_lat": 13.0285, "origin_lng": 77.5197,
    "destination_address": "Ambattur, Chennai", "dest_lat": 13.1143, "dest_lng": 80.1548,
    "has_insurance": True, "declared_value": 100000,
}


@unittest.skipUnless(HAVE_SQLITE, "pip install aiosqlite to run the database tests")
class TestPortal(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
        from sqlalchemy.pool import StaticPool
        from app.db.base import Base
        from app.db.session import get_db
        from app.services.demo_seed import seed

        app.dependency_overrides.clear()
        cls.engine = create_async_engine("sqlite+aiosqlite://", poolclass=StaticPool,
                                         connect_args={"check_same_thread": False})
        Session = async_sessionmaker(cls.engine, expire_on_commit=False)

        async def setup():
            async with cls.engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            async with Session() as db:
                await seed(db)

        asyncio.run(setup())

        async def override_db():
            async with Session() as db:
                yield db

        app.dependency_overrides[get_db] = override_db
        cls.tok = {}
        for email in (SHIPPER, SHIPPER2, UNVERIFIED, TRANSPORTER, TRANSPORTER2, ADMIN):
            res = client.post(f"{API}/auth/login", json={"email": email, "password": PW})
            assert res.status_code == 200, res.text
            cls.tok[email] = res.json()["access_token"]

    @classmethod
    def tearDownClass(cls):
        app.dependency_overrides.clear()

    def h(self, email):
        return {"Authorization": f"Bearer {self.tok[email]}"}

    def state(self, email):
        res = client.get(f"{API}/portal/state", headers=self.h(email))
        self.assertEqual(res.status_code, 200, res.text)
        return res.json()

    # ---------------------------------------------------------------- auth

    def test_01_login_and_me(self):
        res = client.post(f"{API}/auth/login", json={"email": SHIPPER.upper(), "password": PW}).json()
        self.assertEqual(res["role"], "SHIPPER")
        me = client.get(f"{API}/auth/me", headers=self.h(SHIPPER)).json()
        self.assertEqual(me["email"], SHIPPER)
        self.assertNotIn("hashed_password", me)

    def test_02_wrong_password_and_missing_token(self):
        self.assertEqual(client.post(f"{API}/auth/login", json={"email": SHIPPER, "password": "nope!!"}).status_code, 401)
        self.assertEqual(client.get(f"{API}/portal/state").status_code, 401)
        self.assertEqual(client.get(f"{API}/portal/state", headers={"Authorization": "Bearer junk"}).status_code, 401)

    def test_03_register_rules(self):
        base = {"email": "new.shipper@example.com", "password": "secret123", "full_name": "New Shipper",
                "role": "SHIPPER", "gst_number": "29abcde1234f1z5"}
        res = client.post(f"{API}/auth/register", json=base)
        self.assertEqual(res.status_code, 201, res.text)
        self.assertFalse(res.json()["is_verified"])
        self.assertEqual(res.json()["gst_number"], "29ABCDE1234F1Z5")
        self.assertEqual(client.post(f"{API}/auth/register", json=base).status_code, 400)   # same email
        self.assertEqual(client.post(f"{API}/auth/register", json={**base, "email": "x@example.com",
                                                                   "password": "123"}).status_code, 422)
        self.assertEqual(client.post(f"{API}/auth/register", json={**base, "email": "a@example.com",
                                                                   "role": "ADMIN"}).status_code, 403)
        ok = client.post(f"{API}/auth/register", json={**base, "email": "a2@example.com", "role": "ADMIN",
                                                       "admin_code": settings.ADMIN_SIGNUP_CODE})
        self.assertEqual(ok.status_code, 201)

    def test_04_roles_are_checked(self):
        truck = {"truck_type": "Tata 407", "registration_number": "KA09ZZ0001", "max_weight_kg": 2500,
                 "max_volume_cbm": 12, "origin_city": "Bangalore", "origin_lat": 12.97, "origin_lng": 77.59,
                 "destination_city": "Chennai", "dest_lat": 13.08, "dest_lng": 80.27,
                 "available_date": "2030-01-01T06:00:00Z"}
        self.assertEqual(client.post(f"{API}/portal/trucks", json=truck, headers=self.h(SHIPPER)).status_code, 403)
        self.assertEqual(client.post(f"{API}/portal/shipments", json=NEW_SHIPMENT,
                                     headers=self.h(TRANSPORTER)).status_code, 403)
        self.assertEqual(client.post(f"{API}/portal/users/1/kyc", json={"approve": True},
                                     headers=self.h(SHIPPER)).status_code, 403)
        self.assertEqual(client.post(f"{API}/pools/", json={"truck_id": 1, "shipment_ids": []},
                                     headers=self.h(SHIPPER)).status_code, 403)
        # A transporter can't run another transporter's pool
        self.assertEqual(client.post(f"{API}/portal/pools/1/status", json={"status": "IN_TRANSIT"},
                                     headers=self.h(TRANSPORTER2)).status_code, 403)
        # Old ?shipper_id= trick no longer lets you post as someone else
        res = client.post(f"{API}/shipments/?shipper_id=2", json=NEW_SHIPMENT, headers=self.h(SHIPPER))
        self.assertEqual(res.status_code, 403)

    # ---------------------------------------------------------------- what each role sees

    def test_05_state_is_filtered_by_role(self):
        s = self.state(SHIPPER)
        me = s["user"]["id"]
        self.assertTrue(s["shipments"])
        self.assertTrue(all(x["shipper_id"] == me for x in s["shipments"]))
        self.assertTrue(all(x["delivery_otp"] for x in s["shipments"]))   # the owner sees the OTP

        t = self.state(TRANSPORTER)
        self.assertTrue(all(x["transporter_id"] == t["user"]["id"] for x in t["trucks"]))
        self.assertTrue(t["shipments"])
        self.assertTrue(all(x["delivery_otp"] == "" for x in t["shipments"]))  # hidden from the driver
        self.assertNotIn("kyc_document", [k for u in t["users"] if u["id"] != t["user"]["id"] for k in u])

        a = self.state(ADMIN)
        self.assertEqual(len(a["users"]), max(6, len(a["users"])))
        self.assertGreaterEqual(len(a["shipments"]), 20)

    def test_06_pool_numbers_come_from_the_engine(self):
        pools = self.state(ADMIN)["pools"]
        p1 = next(p for p in pools if p["pool_code"] == "POOL-BLR-CHE-01")
        self.assertEqual(p1["split_method"], "space")
        res = client.post(f"{API}/pools/optimize", json={"truck_id": p1["truck_id"], "shipment_ids": p1["shipment_ids"],
                                                         "split_method": "space"})
        self.assertEqual(res.status_code, 200, res.text)
        self.assertAlmostEqual(res.json()["total_trip_cost"], p1["total_trip_cost"], places=2)
        ships = {s["id"]: s for s in self.state(ADMIN)["shipments"]}
        engine = {x["id"]: x["allocated_cost"] for x in res.json()["packed_shipments"]}
        for i in p1["shipment_ids"]:
            self.assertAlmostEqual(ships[i]["allocated_cost"], engine[i], places=2)
        # Pay for the space you use: the shippers together pay at most the trip cost
        self.assertAlmostEqual(p1["revenue"], sum(engine.values()), places=2)
        self.assertLessEqual(p1["revenue"], p1["total_trip_cost"])

    def test_07_space_pricing_maths(self):
        from app.services.cost_splitter import CostSplitter
        rows = [{"id": 1, "weight_kg": 1000, "volume_cbm": 2, "distance_km": 300},   # 25% by weight, full route
                {"id": 2, "weight_kg": 400, "volume_cbm": 8, "distance_km": 150}]    # 50% by volume, half route
        out = {r["shipment_id"]: r for r in CostSplitter.space_split(12000, 300, 4000, 16, rows)}
        self.assertEqual(out[1]["allocated_cost"], 3000.0)
        self.assertEqual(out[2]["allocated_cost"], 3000.0)
        self.assertEqual(out[2]["space_used_pct"], 50.0)
        self.assertEqual(out[2]["route_part_pct"], 50.0)

    # ---------------------------------------------------------------- booking flow

    def test_10_post_options_book(self):
        res = client.post(f"{API}/portal/shipments", json=NEW_SHIPMENT, headers=self.h(SHIPPER))
        self.assertEqual(res.status_code, 200, res.text)
        sid = res.json()["shipment_id"]
        opts = client.get(f"{API}/portal/shipments/{sid}/options", headers=self.h(SHIPPER)).json()
        self.assertTrue(opts, "a Bangalore -> Chennai truck should be offered")
        self.assertEqual(res.json()["status"], "MATCHED")
        # The locked Bangalore -> Chennai pool is not offered (no more bookings once locked)
        self.assertNotIn(1, [o["pool_id"] for o in opts])
        new_pool = [o for o in opts if o["pool_id"] is None]
        self.assertTrue(new_pool, "the empty Bangalore -> Chennai truck should be offered")
        # First shipper on an empty truck pays only for their space, far below a truck alone
        self.assertLess(new_pool[0]["your_share"], new_pool[0]["solo_cost"] / 2)
        for o in opts:
            self.assertLessEqual(o["your_share"], o["trip_cost"])
            self.assertGreaterEqual(o["saving"], 0)
            self.assertIn("market_price", o)
        # Another shipper can't see or book it
        self.assertEqual(client.get(f"{API}/portal/shipments/{sid}/options", headers=self.h(SHIPPER2)).status_code, 403)

        choice = opts[0]
        booked = client.post(f"{API}/portal/shipments/{sid}/book", json={"truck_id": choice["truck_id"]},
                             headers=self.h(SHIPPER))
        self.assertEqual(booked.status_code, 200, booked.text)
        self.assertAlmostEqual(booked.json()["allocated_cost"], choice["your_share"], places=2)
        again = client.post(f"{API}/portal/shipments/{sid}/book", json={"truck_id": choice["truck_id"]},
                            headers=self.h(SHIPPER))
        self.assertEqual(again.status_code, 409)
        s = next(x for x in self.state(SHIPPER)["shipments"] if x["id"] == sid)
        self.assertEqual(s["status"], "POOLED")
        self.assertTrue(s["eway_bill_number"])
        pool = next(p for p in self.state(SHIPPER)["pools"] if p["id"] == s["pool_id"])
        self.assertIn(sid, pool["shipment_ids"])
        self.assertTrue(any(w.get("shipment_id") == sid for w in pool["waypoints"]))
        notes = [n["title"] for n in self.state(TRANSPORTER)["notifications"]]
        self.assertIn("New Load Booked", notes)

    def test_11_unverified_shipper_cannot_book_until_kyc_approved(self):
        res = client.post(f"{API}/portal/shipments", json=NEW_SHIPMENT, headers=self.h(UNVERIFIED))
        sid = res.json()["shipment_id"]
        opts = client.get(f"{API}/portal/shipments/{sid}/options", headers=self.h(UNVERIFIED)).json()
        self.assertTrue(opts)
        blocked = client.post(f"{API}/portal/shipments/{sid}/book", json={"truck_id": opts[0]["truck_id"]},
                              headers=self.h(UNVERIFIED))
        self.assertEqual(blocked.status_code, 403)

        bad = client.post(f"{API}/portal/kyc", json={"document_name": "gst.pdf", "document": "data:application/pdf;base64,AAAA",
                                                     "gst_number": "123"}, headers=self.h(UNVERIFIED))
        self.assertEqual(bad.status_code, 422)
        up = client.post(f"{API}/portal/kyc", json={"document_name": "gst.pdf", "document": "data:application/pdf;base64,AAAA",
                                                    "gst_number": "07AAACD1234E1Z9"}, headers=self.h(UNVERIFIED))
        self.assertEqual(up.status_code, 200, up.text)
        self.assertEqual(up.json()["kyc_status"], "PENDING")
        uid = up.json()["id"]
        admin_view = next(u for u in self.state(ADMIN)["users"] if u["id"] == uid)
        self.assertTrue(admin_view["kyc_document"].startswith("data:"))
        ok = client.post(f"{API}/portal/users/{uid}/kyc", json={"approve": True}, headers=self.h(ADMIN))
        self.assertTrue(ok.json()["is_verified"])
        booked = client.post(f"{API}/portal/shipments/{sid}/book", json={"truck_id": opts[0]["truck_id"]},
                             headers=self.h(UNVERIFIED))
        self.assertEqual(booked.status_code, 200, booked.text)

    # ---------------------------------------------------------------- trip and proof of delivery

    def test_20_trip_status_rules_and_proof_of_delivery(self):
        pools = self.state(TRANSPORTER)["pools"]
        p1 = next(p for p in pools if p["pool_code"] == "POOL-BLR-CHE-01")   # LOCKED in the demo data
        url = f"{API}/portal/pools/{p1['id']}/status"
        self.assertEqual(client.post(url, json={"status": "COMPLETED"}, headers=self.h(TRANSPORTER)).status_code, 409)
        self.assertEqual(client.post(url, json={"status": "IN_TRANSIT"}, headers=self.h(TRANSPORTER)).status_code, 200)
        ships = [s for s in self.state(TRANSPORTER)["shipments"] if s["pool_id"] == p1["id"]]
        self.assertTrue(all(s["status"] == "IN_TRANSIT" for s in ships))
        # Can't finish the trip while deliveries lack proof
        self.assertEqual(client.post(url, json={"status": "COMPLETED"}, headers=self.h(TRANSPORTER)).status_code, 409)
        # Tracking DELIVERED is refused too
        ev = {"pool_id": p1["id"], "status": "DELIVERED", "location_name": "Chennai", "latitude": 13.0, "longitude": 80.2}
        self.assertEqual(client.post(f"{API}/tracking/", json=ev, headers=self.h(TRANSPORTER)).status_code, 409)

        otps = {s["id"]: s["delivery_otp"] for s in self.state(ADMIN)["shipments"]}
        first = ships[0]["id"]
        deliver = f"{API}/portal/shipments/{first}/deliver"
        self.assertEqual(client.post(deliver, json={"otp": "0000", "signature": "data:image/png;base64,AA"},
                                     headers=self.h(TRANSPORTER)).status_code, 400)
        self.assertEqual(client.post(deliver, json={"otp": "4829" if otps[first] != "4829" else "1111",
                                                    "signature": "data:x"}, headers=self.h(TRANSPORTER)).status_code, 400)
        self.assertEqual(client.post(deliver, json={"otp": otps[first]}, headers=self.h(TRANSPORTER)).status_code, 422)
        self.assertEqual(client.post(deliver, json={"otp": otps[first], "signature": "data:x"},
                                     headers=self.h(SHIPPER)).status_code, 403)
        for s in ships:
            res = client.post(f"{API}/portal/shipments/{s['id']}/deliver",
                              json={"otp": otps[s["id"]], "photo": "data:image/png;base64,AA"}, headers=self.h(TRANSPORTER))
            self.assertEqual(res.status_code, 200, res.text)
        self.assertTrue(res.json()["pool_completed"])
        p = next(p for p in self.state(TRANSPORTER)["pools"] if p["id"] == p1["id"])
        self.assertEqual(p["status"], "COMPLETED")
        timeline = client.get(f"{API}/tracking/pool/{p1['id']}", headers=self.h(SHIPPER)).json()
        self.assertIn("DELIVERED", [e["status"] for e in timeline])

        inv = client.get(f"{API}/portal/shipments/{first}/invoice", headers=self.h(ADMIN)).json()
        a = inv["amounts"]
        self.assertAlmostEqual(a["total"], a["freight"] + a["insurance"] + a["cgst"] + a["sgst"], places=2)
        self.assertEqual(len(inv["eway_bill_number"]), 12)

        # Ratings: once per shipment, only by the two sides of the trip
        mine = next(s for s in self.state(SHIPPER)["shipments"] if s["id"] in [x["id"] for x in ships])
        r = client.post(f"{API}/portal/ratings", json={"shipment_id": mine["id"], "rating": 4}, headers=self.h(SHIPPER))
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["to_user_id"], self.state(TRANSPORTER)["user"]["id"])
        self.assertEqual(client.post(f"{API}/portal/ratings", json={"shipment_id": mine["id"], "rating": 5},
                                     headers=self.h(SHIPPER)).status_code, 409)
        self.assertEqual(client.post(f"{API}/portal/ratings", json={"shipment_id": mine["id"], "rating": 5},
                                     headers=self.h(TRANSPORTER2)).status_code, 403)
        back = client.post(f"{API}/portal/ratings", json={"shipment_id": mine["id"], "rating": 5},
                           headers=self.h(TRANSPORTER))
        self.assertEqual(back.json()["to_user_id"], self.state(SHIPPER)["user"]["id"])

    def test_21_cannot_rate_before_delivery(self):
        s = next(x for x in self.state(SHIPPER)["shipments"] if x["status"] == "IN_TRANSIT")
        r = client.post(f"{API}/portal/ratings", json={"shipment_id": s["id"], "rating": 5}, headers=self.h(SHIPPER))
        self.assertEqual(r.status_code, 409)

    def test_22_drops_are_only_ticked_by_proof(self):
        p = next(p for p in self.state(TRANSPORTER)["pools"] if p["status"] == "IN_TRANSIT")
        drop = next(i for i, w in enumerate(p["waypoints"]) if w["type"] == "DROP")
        check = next(i for i, w in enumerate(p["waypoints"]) if w["type"] == "CHECKPOINT")
        url = f"{API}/portal/pools/{p['id']}/waypoints"
        self.assertEqual(client.post(f"{url}/{drop}", json={"completed": True}, headers=self.h(TRANSPORTER)).status_code, 409)
        self.assertEqual(client.post(f"{url}/{check}", json={"completed": True}, headers=self.h(TRANSPORTER)).status_code, 200)

    # ---------------------------------------------------------------- disputes, analytics

    def test_30_disputes(self):
        sid = self.state(SHIPPER)["shipments"][0]["id"]
        res = client.post(f"{API}/portal/disputes", json={"shipment_id": sid, "claim_type": "Damaged Goods",
                                                          "claimed_amount": 5000, "description": "Box crushed",
                                                          "photo_url": "data:image/png;base64,AA"},
                          headers=self.h(SHIPPER))
        self.assertEqual(res.status_code, 200, res.text)
        did = res.json()["dispute_id"]
        self.assertEqual(client.post(f"{API}/portal/disputes", json={"shipment_id": sid, "claim_type": "x",
                                                                     "claimed_amount": 1, "description": "abc"},
                                     headers=self.h(SHIPPER2)).status_code, 403)
        self.assertEqual(client.patch(f"{API}/portal/disputes/{did}", json={"status": "APPROVED"},
                                      headers=self.h(SHIPPER)).status_code, 403)
        ok = client.patch(f"{API}/portal/disputes/{did}", json={"status": "APPROVED", "admin_notes": "Paid"},
                          headers=self.h(ADMIN))
        self.assertEqual(ok.json()["status"], "APPROVED")
        d = next(x for x in self.state(SHIPPER)["disputes"] if x["id"] == did)
        self.assertEqual(d["admin_notes"], "Paid")
        self.assertTrue(d["photo_url"].startswith("data:"))

    def test_31_analytics(self):
        res = client.get(f"{API}/analytics/summary").json()
        self.assertGreaterEqual(res["platform_metrics"]["total_pools"], 3)
        self.assertTrue(res["top_routes"])
        self.assertGreater(res["platform_metrics"]["money_saved_inr"], 0)
        self.assertGreater(res["environmental_impact"]["total_co2_saved_kg"], 0)


if __name__ == "__main__":
    unittest.main()
