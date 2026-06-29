# INF-781 Guía 8 — JWT y Gestión Segura de Sesiones

Proyecto: `inf781-jwt-sessions`

Implementa autenticación con NestJS + PostgreSQL + TypeORM usando:

- Registro y login con contraseña hasheada con `argon2`.
- `accessToken` corto por header `Authorization: Bearer`.
- `refreshToken` largo en cookie `httpOnly`.
- Persistencia del hash del refresh token por sesión/dispositivo.
- Rotación del refresh token.
- Detección de reúso y revocación global.
- Logout por dispositivo.
- Listado de sesiones activas.

## 1. Instalación en Windows

Copiar/descomprimir el proyecto en:

```bat
C:\Users\manue\INF781\inf781-jwt-sessions
```

Entrar al proyecto:

```bat
cd C:\Users\manue\INF781\inf781-jwt-sessions
```

Instalar dependencias:

```bat
npm install
```

## 2. Base de datos PostgreSQL

### Opción A: usando Docker

```bat
docker compose up -d
```

Esto crea automáticamente:

- Base de datos: `jwt_sessions_db`
- Usuario: `jwt_sessions_user`
- Password: `jwt_sessions_password`
- Puerto: `5432`

### Opción B: usando PostgreSQL instalado localmente

Ejecutar el script:

```sql
CREATE USER jwt_sessions_user WITH PASSWORD 'jwt_sessions_password';
CREATE DATABASE jwt_sessions_db OWNER jwt_sessions_user;
GRANT ALL PRIVILEGES ON DATABASE jwt_sessions_db TO jwt_sessions_user;
```

También está en:

```txt
database/create-db.sql
```

## 3. Variables de entorno

El proyecto ya trae un `.env` para pruebas locales. También existe `.env.example`.

Datos principales:

```env
DATABASE_HOST=localhost
DATABASE_PORT=5432
DATABASE_USER=jwt_sessions_user
DATABASE_PASSWORD=jwt_sessions_password
DATABASE_NAME=jwt_sessions_db
JWT_ACCESS_EXPIRES=15m
JWT_REFRESH_EXPIRES=7d
```

No subir `.env` a GitHub. Ya está agregado en `.gitignore`.

## 4. Ejecutar el proyecto

```bat
npm run start:dev
```

Debe levantar en:

```txt
http://localhost:3000
```

## 5. Pruebas en Thunder Client o Postman

Base URL:

```txt
http://localhost:3000
```

### 1) Registrar usuario

**POST** `/auth/register`

Body JSON:

```json
{
  "email": "usuario@test.com",
  "password": "mipassword123"
}
```

Respuesta esperada:

```json
{
  "accessToken": "eyJ..."
}
```

Además, el servidor guarda el `refreshToken` como cookie `httpOnly`.

### 2) Iniciar sesión

**POST** `/auth/login`

Body JSON:

```json
{
  "email": "usuario@test.com",
  "password": "mipassword123"
}
```

Respuesta esperada:

```json
{
  "accessToken": "eyJ..."
}
```

### 3) Ver usuario actual

**GET** `/auth/me`

En Authorization usar:

```txt
Bearer <accessToken>
```

Respuesta esperada:

```json
{
  "sub": "id-del-usuario",
  "email": "usuario@test.com",
  "sessionId": "id-de-la-sesion"
}
```

### 4) Listar sesiones activas

**GET** `/auth/sessions`

En Authorization usar:

```txt
Bearer <accessToken>
```

Respuesta esperada:

```json
[
  {
    "id": "id-de-la-sesion",
    "userAgent": "Thunder Client ...",
    "expiresAt": "fecha",
    "createdAt": "fecha"
  }
]
```

### 5) Renovar token

**POST** `/auth/refresh`

No necesita body. No necesita Authorization. Debe enviarse automáticamente la cookie `refreshToken`.

Respuesta esperada:

```json
{
  "accessToken": "nuevo-access-token"
}
```

En este paso se rota el refresh token: se emite uno nuevo y se actualiza su hash en la base de datos.

### 6) Cerrar sesión

**POST** `/auth/logout`

No necesita body. Usa la cookie `refreshToken`.

Respuesta esperada:

```json
{
  "message": "Sesión cerrada"
}
```

Después del logout, si intenta usar el mismo `accessToken` en `/auth/me`, debe devolver `401 Unauthorized` porque la sesión fue revocada.

## 6. Archivos importantes

```txt
src/auth/auth.service.ts
src/auth/auth.controller.ts
src/auth/refresh-token.entity.ts
src/auth/strategies/access-token.strategy.ts
src/auth/strategies/refresh-token.strategy.ts
src/users/user.entity.ts
src/users/users.service.ts
src/main.ts
```

## 7. Nota para defender ante el docente

El `accessToken` sirve para acceder a rutas protegidas durante poco tiempo. El `refreshToken` sirve para pedir nuevos access tokens sin volver a escribir usuario y contraseña. Para mayor seguridad, el refresh token no se guarda en texto plano: solo se guarda su hash en la tabla `refresh_tokens`. Cuando se hace refresh, se genera un refresh nuevo y se invalida el anterior. Si alguien intenta reutilizar un refresh viejo, el sistema detecta posible robo y revoca todas las sesiones del usuario.
