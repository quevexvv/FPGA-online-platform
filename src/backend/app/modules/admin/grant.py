import argparse

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import create_database_engine
from app.modules.auth.repository import find_user


def main():
    parser = argparse.ArgumentParser(description="Grant or revoke local administrative access")
    parser.add_argument("email")
    parser.add_argument("--revoke", action="store_true")
    args = parser.parse_args()
    engine = create_database_engine(get_settings())
    try:
        with Session(engine) as db, db.begin():
            user = find_user(db, args.email.strip().lower())
            if user is None or not user.is_active:
                parser.exit(1, "Active account not found\n")
            user.local_admin = not args.revoke
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
