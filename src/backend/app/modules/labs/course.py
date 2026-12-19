"""Install the course materials that have a batch hardware test set."""

import argparse
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import create_database_engine
from app.modules.bookings.models import LabPolicy
from app.modules.bookings.service import lock_board
from app.modules.labs.authoring import Content, publish_draft, save_version
from app.modules.labs.models import AuthoredLab, Lab
from app.modules.users.models import User, UserRole

LAB2_ID = UUID("8a71cce8-2886-4bce-b2e8-b01668bf86ea")
LAB2 = Content(
    title="ЛР2. Бегущий светодиод",
    description="Последовательная схема с изменяемым направлением сдвига.",
    statement=(
        "При reset на положительном фронте clk включите только dout[0]. "
        "На каждом следующем фронте перемещайте единицу по кольцу из 18 выходов. "
        "При din[0]=0 переходите к следующему старшему биту, при din[0]=1 — к младшему. "
        "После последнего бита продолжайте с противоположного конца."
    ),
    kind="sequential",
    template=(
        "module student_top(input wire clk, input wire reset, input wire [9:0] din,\n"
        "                   output reg [17:0] dout);\n"
        "    always @(posedge clk) begin\n"
        "        // Реализуйте сброс и циклический сдвиг.\n"
        "    end\nendmodule\n"
    ),
    vectors=[
        {
            "is_public": True,
            "reset_before": True,
            "din": "0x000",
            "steps": 0,
            "expected_dout": "0x00001",
        },
        {
            "is_public": True,
            "reset_before": False,
            "din": "0x000",
            "steps": 3,
            "expected_dout": "0x00008",
        },
        {
            "is_public": True,
            "reset_before": False,
            "din": "0x001",
            "steps": 1,
            "expected_dout": "0x00004",
        },
    ],
)


def install_lab2(db, teacher_id, catalog):
    lock_board(db)
    teacher = db.get(User, teacher_id)
    if teacher is None or teacher.role != UserRole.teacher or not teacher.is_active:
        raise ValueError("An active teacher account is required")
    if db.get(Lab, LAB2_ID) is not None:
        existing = db.get(AuthoredLab, LAB2_ID)
        if existing is None or existing.owner_id != teacher_id:
            raise ValueError("This course laboratory already belongs to another configuration")
        return False

    lab = Lab(id=LAB2_ID, **LAB2.model_dump(exclude={"vectors"}))
    db.add(lab)
    db.flush()
    authored = AuthoredLab(
        lab_id=lab.id, owner_id=teacher_id, draft_id=save_version(db, lab.id, LAB2)
    )
    db.add(authored)
    db.add(LabPolicy(lab_id=lab.id, position=2))
    publish_draft(db, authored, catalog)
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--teacher-id", required=True, type=UUID)
    args = parser.parse_args()
    settings = get_settings()
    engine = create_database_engine(settings)
    try:
        with Session(engine) as db, db.begin():
            created = install_lab2(db, args.teacher_id, settings.published_tests_dir)
        print(f"{LAB2_ID}: {'installed' if created else 'already installed'}")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
