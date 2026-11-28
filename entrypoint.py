import hashlib
import json
import os
import signal
import sqlite3
import subprocess
import sys
import time
from datetime import datetime, timezone

import psycopg2

DATA_DIR = "/data"
DB_PATH = os.path.join(DATA_DIR, "data.db")
SET_DIR = os.path.join(DATA_DIR, "data")
SET_PATH = os.path.join(SET_DIR, "set.json")
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
PORT = os.environ.get("PORT", "3000").strip() or "3000"

SEED_PAGES = [
    (
        "FrontPage",
        """[목차]
== 개요 ==
'''FOLIO (폴리오)'''는 [[아텔리에 시티]]의 공식 위키 백과사전입니다.
도시의 입법·사법·행정·대학·경제·문화 전반의 사건과 인물, 제도를 자유롭게 기록하고 토론할 수 있습니다. ~~물론 나무위키 감성 취소선 드립도 환영합니다.~~

 * 상단 '''로그인''' 메뉴에서 '''ONEID 통합 로그인'''으로 바로 접속해 문서를 작성·편집할 수 있습니다.

== 주요 문서 ==
 * [[아텔리에 시티]] — 도시 생태계 총람
 * [[ATELIER J]] — 통합 포털 허브
 * [[ONEID]] — 통합 시민 계정
 * [[ONE BANK]] — 중앙은행 및 송금
 * [[AGORA]] — 가상 국민의회 · 입법부
 * [[CURIA]] — 중앙사법원 · 전자소송
 * [[VERITAS 아텔리에 국립대학교]] — 국립대학 · CBT 국가고시원
 * [[AXIS]] — 다차원 성향 · 설문 포털
 * [[KINECTA]] — 웹·이미지·동영상 검색 포탈
 * [[ЦНИИ-1 중앙인민수감교화소]] — 교정 및 채석 노역
""",
    ),
    (
        "아텔리에 시티",
        """[[분류:아텔리에 시티]]
[목차]
== 개요 ==
[[ATELIER J]]를 중심으로 구축된 가상 도시·웹 생태계.
삼권분립([[AGORA]] 입법, [[CURIA]] 사법, 통합 운영정책 집행)과 교육([[VERITAS 아텔리에 국립대학교]]), 금융([[ONE BANK]]), 부동산([[CADASTRE]]), 검색([[KINECTA]]), 성향 분석([[AXIS]])이 [[ONEID]] 단일 계정으로 연결되어 있다.

== 주요 기관 및 서비스 ==
 * '''계정 · 금융''': [[ONEID]], [[ONE BANK]], [[CADASTRE]]
 * '''입법 · 사법 · 교정''': [[AGORA]], [[CURIA]], [[ЦНИИ-1 중앙인민수감교화소]]
 * '''교육 · 미디어 · 포털''': [[VERITAS 아텔리에 국립대학교]], [[KINECTA]], [[AXIS]]
""",
    ),
    (
        "ATELIER J",
        """[[분류:아텔리에 시티/서비스]]
== 개요 ==
[[아텔리에 시티]]의 모든 웹 프로젝트를 한눈에 모아보는 통합 허브 포털.
""",
    ),
    (
        "ONEID",
        """[[분류:아텔리에 시티/서비스]]
== 개요 ==
[[아텔리에 시티]] 전역에서 사용하는 통합 PKCE OAuth 계정 시스템.
회원가입 후 하나의 아이디와 닉네임으로 [[AGORA]], [[CURIA]], [[VERITAS 아텔리에 국립대학교]], [[AXIS]], 그리고 이 위키까지 모두 로그인할 수 있다.
""",
    ),
    (
        "ONE BANK",
        """[[분류:아텔리에 시티/경제]]
== 개요 ==
시민들의 가상 자산을 관리하는 중앙은행.
[[VERITAS 아텔리에 국립대학교]] 입학금·고시 응시료·장학금, [[CURIA]] 소송 착수금 및 강제추심, [[CADASTRE]] 부동산 거래가 모두 이곳의 계좌와 실시간으로 연동된다.
""",
    ),
    (
        "AGORA",
        """[[분류:아텔리에 시티/정부]]
== 개요 ==
300석 의석 배분과 정당 창당, 법안 표결이 이루어지는 가상 국민의회.
의장 승인 시 통합 운영정책으로 즉시 반영된다.
""",
    ),
    (
        "CURIA",
        """[[분류:아텔리에 시티/사법]]
== 개요 ==
민·형사 전자소송과 판결 선고를 담당하는 중앙사법원.
[[VERITAS 아텔리에 국립대학교]] 국가사법시험에 합격한 공인변호사만 소송대리인으로 선임할 수 있으며, 종국판결 선고 시 [[ONE BANK]] 강제추심, [[CADASTRE]] 부동산 몰수, [[ЦНИИ-1 중앙인민수감교화소]] 구속 수감이 전산으로 자동 집행된다.
""",
    ),
    (
        "VERITAS 아텔리에 국립대학교",
        """[[분류:아텔리에 시티/교육]]
== 개요 ==
5개 단과대학과 실전 CBT 국가고시원을 운영하는 국립대학교.
2026학년도부터 신입학 본고사(입학시험, 80점 이상)에 합격해야 단과대학 입학이 가능하며, 학사 종합시험과 국가사법시험·회계분석사·언론인 시험을 주관한다.
""",
    ),
    (
        "AXIS",
        """[[분류:아텔리에 시티/서비스]]
== 개요 ==
일상 습관을 다차원 축으로 분석하는 MBTI형 인터랙티브 설문 포털.
[[ONEID]] 로그인과 실시간 참여자 분포 통계를 지원하며, 첫 번째 테스트로 '일상 습관 기반 정치 성향 & 정당 노선 테스트'가 탑재되어 있다.
""",
    ),
    (
        "KINECTA",
        """[[분류:아텔리에 시티/서비스]]
== 개요 ==
웹·뉴스·위키·이미지·동영상을 통합 검색할 수 있는 서핑 포탈.
""",
    ),
    (
        "ЦНИИ-1 중앙인민수감교화소",
        """[[분류:아텔리에 시티/사법]]
== 개요 ==
[[CURIA]]의 유죄 판결 또는 직권 영장으로 수감되는 교정시설.
수감 시 통합 닉네임에 `[⛓️ 수감중]` 표식이 붙으며, 채석장 노역(20회당 형기 1분 단축)·반성문·보석금 제도를 통해 출소할 수 있다. ~~두부 사식도 영치 가능하다.~~
""",
    ),
]


def ensure_dirs():
    os.makedirs(SET_DIR, exist_ok=True)
    if not os.path.exists(SET_PATH):
        with open(SET_PATH, "w", encoding="utf-8") as f:
            json.dump({"db": "data", "db_type": "sqlite"}, f)


def pg_conn():
    if not DATABASE_URL:
        return None
    return psycopg2.connect(DATABASE_URL)


def restore_from_pg():
    conn = pg_conn()
    if not conn:
        return
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS opennamu_snapshots (
                        id INTEGER PRIMARY KEY,
                        db_bytes BYTEA,
                        set_bytes BYTEA,
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    );
                    """
                )
                cur.execute("SELECT db_bytes, set_bytes FROM opennamu_snapshots WHERE id = 1")
                row = cur.fetchone()
                if row:
                    db_bytes, set_bytes = row
                    if db_bytes:
                        with open(DB_PATH, "wb") as f:
                            f.write(bytes(db_bytes))
                    if set_bytes:
                        with open(SET_PATH, "wb") as f:
                            f.write(bytes(set_bytes))
                    print("[SYNC] Restored data.db from Neon PostgreSQL", flush=True)
    except Exception as e:
        print(f"[SYNC] Restore warning: {e}", flush=True)
    finally:
        conn.close()


def save_to_pg():
    if not DATABASE_URL or not os.path.exists(DB_PATH):
        return
    conn = pg_conn()
    if not conn:
        return
    try:
        # WAL checkpoint so data.db contains all committed pages
        try:
            sconn = sqlite3.connect(DB_PATH, timeout=5)
            sconn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
            sconn.close()
        except Exception:
            pass

        with open(DB_PATH, "rb") as f:
            db_bytes = f.read()
        set_bytes = None
        if os.path.exists(SET_PATH):
            with open(SET_PATH, "rb") as f:
                set_bytes = f.read()

        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO opennamu_snapshots (id, db_bytes, set_bytes, updated_at)
                    VALUES (1, %s, %s, NOW())
                    ON CONFLICT (id) DO UPDATE
                    SET db_bytes = EXCLUDED.db_bytes,
                        set_bytes = EXCLUDED.set_bytes,
                        updated_at = NOW();
                    """,
                    (psycopg2.Binary(db_bytes), psycopg2.Binary(set_bytes) if set_bytes else None),
                )
    except Exception as e:
        print(f"[SYNC] Save warning: {e}", flush=True)
    finally:
        conn.close()


def seed_initial_wiki():
    if not os.path.exists(DB_PATH):
        return False
    try:
        sconn = sqlite3.connect(DB_PATH, timeout=10)
        cur = sconn.cursor()
        cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='data'")
        if not cur.fetchone():
            sconn.close()
            return False

        # Set wiki name & default skin & ACL if not yet seeded
        cur.execute("SELECT data FROM other WHERE name = 'name' LIMIT 1")
        name_row = cur.fetchone()
        if not name_row or name_row[0] in ("", "wiki", "Wiki", "아텔리에 위키"):
            cur.execute("DELETE FROM other WHERE name IN ('name', 'frontpage', 'skin')")
            cur.execute("INSERT INTO other (name, data, coverage) VALUES ('name', 'FOLIO', '')")
            cur.execute("INSERT INTO other (name, data, coverage) VALUES ('frontpage', 'FrontPage', '')")
            cur.execute("INSERT INTO other (name, data, coverage) VALUES ('skin', 'ringo', '')")

        cur.execute(
            "UPDATE data SET data = ? WHERE title = 'FrontPage' AND data LIKE '%아텔리에 위키%'",
            (SEED_PAGES[0][1],),
        )

        now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
        inserted = 0
        for title, body in SEED_PAGES:
            cur.execute("SELECT title FROM data WHERE title = ? LIMIT 1", (title,))
            if cur.fetchone():
                continue
            cur.execute("INSERT INTO data (title, data) VALUES (?, ?)", (title, body))
            cur.execute("SELECT COALESCE(MAX(CAST(id AS INTEGER)), 0) FROM history WHERE title = ?", (title,))
            next_rev = (cur.fetchone()[0] or 0) + 1
            cur.execute(
                """
                INSERT INTO history (id, title, data, date, ip, send, leng, hide, type)
                VALUES (?, ?, ?, ?, ?, ?, ?, '', '')
                """,
                (str(next_rev), title, body, now_str, "ATELIER_SYSTEM", "초기 문서 구축", f"+{len(body)}"),
            )
            cur.execute(
                "INSERT INTO rc (id, title, date, type) VALUES (?, ?, ?, '')",
                (str(next_rev), title, now_str),
            )
            inserted += 1

        sconn.commit()
        sconn.close()
        if inserted:
            print(f"[SEED] Seeded {inserted} initial wiki documents", flush=True)
            save_to_pg()
        return True
    except Exception as e:
        print(f"[SEED] Seed warning: {e}", flush=True)
        return False


def file_sig():
    if not os.path.exists(DB_PATH):
        return ""
    h = hashlib.md5()
    with open(DB_PATH, "rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()


def main():
    ensure_dirs()
    restore_from_pg()

    proc = subprocess.Popen(["/usr/local/bin/openNAMU", PORT], cwd=DATA_DIR)

    def handle_sig(signum, _frame):
        save_to_pg()
        proc.terminate()
        try:
            proc.wait(timeout=8)
        except Exception:
            proc.kill()
        sys.exit(0)

    signal.signal(signal.SIGTERM, handle_sig)
    signal.signal(signal.SIGINT, handle_sig)

    seeded = False
    last_sig = file_sig()
    last_sync = time.time()

    while proc.poll() is None:
        time.sleep(2)
        if not seeded:
            seeded = seed_initial_wiki()
            if seeded:
                last_sig = file_sig()
        if time.time() - last_sync >= 15:
            cur_sig = file_sig()
            if cur_sig and cur_sig != last_sig:
                save_to_pg()
                last_sig = cur_sig
            last_sync = time.time()

    save_to_pg()
    sys.exit(proc.returncode or 0)


if __name__ == "__main__":
    main()
