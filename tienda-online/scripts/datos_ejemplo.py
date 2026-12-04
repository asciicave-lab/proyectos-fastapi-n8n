"""Llena la tienda con datos de ejemplo.

Uso (desde la carpeta tienda-online):
    .\\.venv\\Scripts\\python.exe -m scripts.datos_ejemplo

Se puede ejecutar varias veces: no duplica nada.
"""
from sqlalchemy import func, select

from app.config import settings
from app.database import SessionLocal
from app.migraciones import aplicar_migraciones
from app.models import Categoria, Producto, Rol
from app.servicios.usuarios import crear_si_no_existe

CLIENTE_EMAIL = "cliente@tienda.local"
CLIENTE_PASSWORD = "cliente1234"

# (nombre, descripción, precio en céntimos, stock)
CATALOGO = {
    "Electrónica": [
        ("Auriculares inalámbricos", "Cancelación de ruido y 30 horas de batería.", 5990, 25),
        ("Teclado mecánico", "Interruptores táctiles, retroiluminación y diseño compacto.", 8900, 12),
        ("Ratón ergonómico", "Vertical, silencioso y con 6 botones programables.", 3450, 30),
        ("Monitor 27 pulgadas", "Panel IPS 2K a 144 Hz.", 24900, 4),
        ("Cargador USB-C 65 W", "Carga rápida para portátil y móvil.", 2999, 0),
    ],
    "Hogar": [
        ("Cafetera italiana", "Acero inoxidable, 6 tazas. Apta para inducción.", 2490, 40),
        ("Lámpara de escritorio LED", "Tres tonos de luz y brazo flexible.", 3900, 18),
        ("Juego de sartenes", "Tres sartenes antiadherentes sin PFOA.", 6400, 7),
        ("Manta de sofá", "Tejido suave de 130 x 170 cm.", 2900, 22),
    ],
    "Deportes": [
        ("Esterilla de yoga", "Antideslizante, 6 mm de grosor.", 2200, 35),
        ("Botella térmica", "Mantiene el frío 24 h y el calor 12 h. 750 ml.", 1850, 50),
        ("Mancuernas 2 x 5 kg", "Recubiertas de neopreno.", 4500, 3),
        ("Zapatillas de running", "Amortiguación ligera para entrenar a diario.", 7990, 15),
    ],
    "Libros": [
        ("Aprende Python desde cero", "Guía práctica con ejercicios resueltos.", 3200, 20),
        ("Cocina fácil para cada día", "120 recetas rápidas y sanas.", 1990, 14),
        ("Breve historia del arte", "De las cuevas al arte digital.", 2750, 9),
    ],
}


def main() -> None:
    aplicar_migraciones()
    with SessionLocal() as db:
        crear_si_no_existe(db, settings.admin_email, "Administración", settings.admin_password, Rol.admin)
        crear_si_no_existe(db, CLIENTE_EMAIL, "Cliente de prueba", CLIENTE_PASSWORD, Rol.cliente)

        if db.scalar(select(func.count()).select_from(Producto)):
            print("Ya había productos: no se añaden más.")
        else:
            for nombre_cat, productos in CATALOGO.items():
                categoria = Categoria(nombre=nombre_cat)
                db.add(categoria)
                for nombre, descripcion, precio, stock in productos:
                    db.add(Producto(nombre=nombre, descripcion=descripcion,
                                    precio_centimos=precio, stock=stock, categoria=categoria))
            db.commit()
            total = sum(len(p) for p in CATALOGO.values())
            print(f"Creadas {len(CATALOGO)} categorías y {total} productos.")

    print("\nCuentas para entrar:")
    print(f"  Administrador: {settings.admin_email} / {settings.admin_password}")
    print(f"  Cliente:       {CLIENTE_EMAIL} / {CLIENTE_PASSWORD}")


if __name__ == "__main__":
    main()
