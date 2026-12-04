from .test_pedidos import comprar


def test_estadisticas(client, admin, cliente, crear_producto):
    taza = crear_producto(nombre="Taza", precio_centimos=800, stock=20)
    libro = crear_producto(nombre="Libro", precio_centimos=2000, stock=3)

    a = comprar(client, cliente, taza, cantidad=5)       # pagado -> cuenta
    b = comprar(client, cliente, libro, cantidad=1)      # pagado -> cuenta
    comprar(client, cliente, taza, cantidad=1)           # pendiente -> no cuenta
    for pedido in (a, b):
        client.post(f"/api/pedidos/{pedido['id']}/pagar", headers=cliente)

    e = client.get("/api/admin/estadisticas", headers=admin).json()
    assert e["ventas_totales_centimos"] == 5 * 800 + 2000
    assert e["pedidos_por_estado"]["pagado"] == 2
    assert e["pedidos_por_estado"]["pendiente"] == 1
    assert e["num_clientes"] == 1
    assert e["mas_vendidos"][0] == {"producto_id": taza["id"], "nombre": "Taza", "unidades": 5, "ingresos_centimos": 4000}
    assert [p["nombre"] for p in e["stock_bajo"]] == ["Libro"]  # quedan 2
    assert len(e["ventas_ultimos_dias"]) == 7
    assert e["ventas_ultimos_dias"][-1]["total_centimos"] == 6000  # hoy
