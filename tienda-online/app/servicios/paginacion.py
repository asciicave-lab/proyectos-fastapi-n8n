import math

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session


def paginar(db: Session, consulta: Select, pagina: int, por_pagina: int) -> dict:
    """Ejecuta la consulta devolviendo solo una página y el total de resultados."""
    total = db.scalar(select(func.count()).select_from(consulta.order_by(None).subquery())) or 0
    items = db.scalars(consulta.offset((pagina - 1) * por_pagina).limit(por_pagina)).all()
    return {
        "total": total,
        "pagina": pagina,
        "por_pagina": por_pagina,
        "paginas": max(1, math.ceil(total / por_pagina)),
        "items": list(items),
    }
