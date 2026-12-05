import os
from backend.app import create_app
from backend.app.models.models import db

app = create_app()

if __name__ == '__main__':
    with app.app_context():
        # Initialize tables if connected
        try:
            db.create_all()
            print("Database connected and verified.")
        except Exception as e:
            print(f"Database connection notice (MySQL local mode): {e}")

    port = int(os.getenv('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=True)
