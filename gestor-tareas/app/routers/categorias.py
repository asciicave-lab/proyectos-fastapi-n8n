from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from .. import crud, schemas
from ..database import get_db

router = APIRouter(prefix="/categorias", tags=["Categorías"])


@router.get("", response_model=list[schemas.CategoriaLeer])
def listar(db: Session = Depends(get_db)):
    return crud.listar_categorias(db)


@router.post("", response_model=schemas.CategoriaLeer, status_code=status.HTTP_201_CREATED)
def crear(datos: schemas.CategoriaCrear, db: Session = Depends(get_db)):
    return crud.crear_categoria(db, datos)


@router.get("/{categoria_id}", response_model=schemas.CategoriaLeer)
def obtener(categoria_id: int, db: Session = Depends(get_db)):
    return crud.obtener_categoria(db, categoria_id)


@router.delete("/{categoria_id}", status_code=status.HTTP_204_NO_CONTENT)
def borrar(categoria_id: int, db: Session = Depends(get_db)):
    crud.borrar_categoria(db, categoria_id)
