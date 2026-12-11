# Importar chats de WhatsApp

[← Volver al README](../README.md)

Cada mensaje queda como una nota separada, con su fecha y hora originales.

## Pasos

1. En WhatsApp: abrí el chat o grupo → ⋮ → **Más → Exportar chat → Sin multimedia**.
2. Si te llega un `.zip`, descomprimilo para obtener el `.txt`.
3. En la web: **Importar de WhatsApp** (barra lateral) → elegí uno o varios `.txt`, o pegá el texto. De cada chat ves cuántas notas salen, el primer y el último mensaje, y el formato de fecha detectado.

Los mensajes de varias líneas se mantienen juntos. Multimedia, mensajes eliminados y avisos del sistema se omiten. El feed ordena las notas cronológicamente aunque el archivo venga desordenado.

## Formatos que entiende

- iPhone: `[18/11/2026, 14:22:05] Nombre: texto`
- Android: `18/11/2026 14:22 - Nombre: texto`
- Horas de 12 o 24 (`p. m.`, `PM`); separadores `/`, `.` o `-`.
- Fechas día/mes/año, mes/día/año (exportaciones en inglés) o año primero (`2026-11-18`).

El orden día/mes o mes/día se detecta solo. Si las fechas se pueden leer de las dos formas, la vista previa lo avisa: mirá el primer y el último mensaje y cambiá el formato a mano antes de importar.

## Ya importado

El diálogo lista cada chat importado con su cantidad de notas y un botón **Borrar**. Para corregir una importación, borrá ese chat y volvé a importar el archivo original. Las notas importadas antes de esta versión aparecen como «Importado antes de esta versión»: si algún chat salió pegado o desordenado, borralas ahí y reimportá el `.txt` (si no, quedan repetidas). Las carpetas con contraseña bloqueadas no se tocan.

Importar dos veces el mismo chat (mismo nombre de archivo) no duplica nada. Con un archivo de otro nombre, se toma como otro chat.

## El grupo en sí

WhatsApp no permite que otra app lea o escriba ahí, así que **el reemplazo es manual**: a partir de ahora anotás en la web (instalada en el celular) y el grupo queda como archivo.
