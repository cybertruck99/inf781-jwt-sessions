-- Usar esto solo si NO usa Docker.
-- Ejecutar como usuario postgres en pgAdmin o psql.
CREATE USER jwt_sessions_user WITH PASSWORD 'jwt_sessions_password';
CREATE DATABASE jwt_sessions_db OWNER jwt_sessions_user;
GRANT ALL PRIVILEGES ON DATABASE jwt_sessions_db TO jwt_sessions_user;
