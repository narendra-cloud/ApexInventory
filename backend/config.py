import os
from datetime import timedelta
from dotenv import load_dotenv

load_dotenv()

_WEAK_VALUES = {
    '',
    'smart-inventory-secret-dev-2026',
    'smart-inventory-jwt-secret-dev-2026',
    'changeme',
    'secret',
    'rootpassword',
    'inventory_pass',
    'password',
}


def _require_strong_secret(env_var: str) -> str:
    value = (os.getenv(env_var) or '').strip()
    if not value or value.lower() in _WEAK_VALUES or len(value) < 32:
        raise RuntimeError(
            f"{env_var} must be set to a strong secret (>= 32 characters) and cannot use hardcoded defaults."
        )
    return value


class Config:
    SECRET_KEY = _require_strong_secret('SECRET_KEY')
    JWT_SECRET_KEY = _require_strong_secret('JWT_SECRET_KEY')
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=12)

    # MySQL Database connection URI (fail closed when DB credentials are missing)
    DB_USER = os.getenv('DB_USER', '')
    DB_PASSWORD = os.getenv('DB_PASSWORD', '')
    DB_HOST = os.getenv('DB_HOST', 'localhost')
    DB_PORT = os.getenv('DB_PORT', '3306')
    DB_NAME = os.getenv('DB_NAME', 'smart_inventory_db')

    SQLALCHEMY_DATABASE_URI = os.getenv('DATABASE_URL') or (
        f"mysql+pymysql://{DB_USER}:{DB_PASSWORD}@{DB_HOST}:{DB_PORT}/{DB_NAME}"
        if DB_USER and DB_PASSWORD
        else ''
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False

    # Machine Learning configuration
    ML_MIN_HISTORICAL_DAYS = 7
    DEFAULT_SAFETY_BUFFER = 5
