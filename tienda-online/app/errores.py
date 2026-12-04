"""Errores de la aplicación. Los servicios los lanzan y main.py los convierte en HTTP."""


class ErrorTienda(Exception):
    status_code = 400

    def __init__(self, mensaje: str):
        super().__init__(mensaje)
        self.mensaje = mensaje


class OperacionNoValida(ErrorTienda):
    status_code = 400


class NoAutenticado(ErrorTienda):
    status_code = 401


class Prohibido(ErrorTienda):
    status_code = 403


class NoEncontrado(ErrorTienda):
    status_code = 404


class Conflicto(ErrorTienda):
    status_code = 409


class StockInsuficiente(Conflicto):
    pass
