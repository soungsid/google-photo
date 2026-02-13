from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from starlette.middleware.sessions import SessionMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app
app = FastAPI(
    title="Google Photos Manager",
    description="Application de gestion et optimisation de bibliothèque Google Photos",
    version="1.0.0"
)

# Add session middleware for OAuth
app.add_middleware(
    SessionMiddleware,
    secret_key=os.environ.get("JWT_SECRET", "your-secret-key-change-in-production")
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# Store db in app state for access in routers
app.state.db = db

# Import and include routers
from routers.auth import router as auth_router
from routers.photos import router as photos_router
from routers.sync import router as sync_router
from routers.duplicates import router as duplicates_router

# Create API router
from fastapi import APIRouter
api_router = APIRouter(prefix="/api")

# Include sub-routers
api_router.include_router(auth_router)
api_router.include_router(photos_router)
api_router.include_router(sync_router)
api_router.include_router(duplicates_router)

# Health check endpoint
@api_router.get("/")
async def root():
    return {"message": "Google Photos Manager API", "status": "healthy"}

@api_router.get("/health")
async def health():
    return {"status": "healthy"}

# Include main API router
app.include_router(api_router)

# Mount static files for media
MEDIA_DIR = Path("/app/media")
MEDIA_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/media", StaticFiles(directory=str(MEDIA_DIR)), name="media")

# Create MongoDB indexes on startup
@app.on_event("startup")
async def startup_db_client():
    logger.info("Creating MongoDB indexes...")
    try:
        # Photos collection indexes
        await db.photos.create_index("id", unique=True)
        await db.photos.create_index("user_id")
        await db.photos.create_index("google_photo_id")
        await db.photos.create_index("phash")
        await db.photos.create_index("taken_date")
        await db.photos.create_index("similar_group_id")
        await db.photos.create_index("is_deleted")
        
        # Text index for search
        await db.photos.create_index([
            ("filename", "text"),
            ("tags", "text")
        ])
        
        # Users collection indexes
        await db.users.create_index("id", unique=True)
        await db.users.create_index("google_id", unique=True)
        await db.users.create_index("email")
        
        # Sync status collection indexes
        await db.sync_status.create_index("user_id", unique=True)
        
        # Duplicate groups collection indexes
        await db.duplicate_groups.create_index("id", unique=True)
        await db.duplicate_groups.create_index("user_id")
        
        logger.info("MongoDB indexes created successfully")
    except Exception as e:
        logger.error(f"Error creating indexes: {e}")

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
