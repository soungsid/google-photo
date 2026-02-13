from fastapi import APIRouter, HTTPException, Request, Depends
from pydantic import BaseModel
from datetime import datetime, timezone, timedelta
from typing import Optional
import os
import jwt
import logging
from motor.motor_asyncio import AsyncIOMotorDatabase

from models.user import User, UserResponse, TokenResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["auth"])

# JWT Configuration
JWT_SECRET = os.environ.get("JWT_SECRET", "your-secret-key-change-in-production")
JWT_ALGORITHM = "HS256"
JWT_EXPIRATION_HOURS = 24


class GoogleAuthRequest(BaseModel):
    code: Optional[str] = None
    credential: Optional[str] = None  # For ID token from Google One Tap
    redirect_uri: Optional[str] = None


def get_db(request: Request) -> AsyncIOMotorDatabase:
    return request.app.state.db


def create_jwt_token(user_id: str, email: str) -> str:
    """Create a JWT token for the user."""
    payload = {
        "sub": user_id,
        "email": email,
        "exp": datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRATION_HOURS),
        "iat": datetime.now(timezone.utc)
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def verify_jwt_token(token: str) -> dict:
    """Verify and decode a JWT token."""
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        return payload
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expiré")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Token invalide")


async def get_current_user(request: Request) -> User:
    """Get the current authenticated user from the JWT token."""
    auth_header = request.headers.get("Authorization")
    if not auth_header or not auth_header.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Non authentifié")
    
    token = auth_header.split(" ")[1]
    payload = verify_jwt_token(token)
    
    db = get_db(request)
    user_doc = await db.users.find_one({"id": payload["sub"]}, {"_id": 0})
    
    if not user_doc:
        raise HTTPException(status_code=401, detail="Utilisateur non trouvé")
    
    return User(**user_doc)


@router.post("/google", response_model=TokenResponse)
async def google_auth(auth_request: GoogleAuthRequest, request: Request):
    """
    Handle Google OAuth2 authentication.
    REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
    """
    import httpx
    from google.oauth2 import id_token
    from google.auth.transport import requests as google_requests
    
    db = get_db(request)
    client_id = os.environ.get("GOOGLE_CLIENT_ID")
    client_secret = os.environ.get("GOOGLE_CLIENT_SECRET")
    
    if not client_id or not client_secret:
        raise HTTPException(status_code=500, detail="Google OAuth non configuré")
    
    user_info = None
    access_token_google = None
    refresh_token_google = None
    
    # Handle ID token (from Google One Tap or credential response)
    if auth_request.credential:
        try:
            # Verify the ID token
            idinfo = id_token.verify_oauth2_token(
                auth_request.credential,
                google_requests.Request(),
                client_id
            )
            user_info = {
                "id": idinfo["sub"],
                "email": idinfo["email"],
                "name": idinfo.get("name", idinfo["email"].split("@")[0]),
                "picture": idinfo.get("picture")
            }
        except Exception as e:
            logger.error(f"Error verifying ID token: {e}")
            raise HTTPException(status_code=400, detail="Token Google invalide")
    
    # Handle authorization code
    elif auth_request.code:
        try:
            # Exchange code for tokens
            async with httpx.AsyncClient() as client:
                token_response = await client.post(
                    "https://oauth2.googleapis.com/token",
                    data={
                        "code": auth_request.code,
                        "client_id": client_id,
                        "client_secret": client_secret,
                        "redirect_uri": auth_request.redirect_uri,
                        "grant_type": "authorization_code"
                    }
                )
                
                if token_response.status_code != 200:
                    logger.error(f"Token exchange failed: {token_response.text}")
                    raise HTTPException(status_code=400, detail="Échec de l'échange du code")
                
                tokens = token_response.json()
                access_token_google = tokens.get("access_token")
                refresh_token_google = tokens.get("refresh_token")
                
                # Get user info
                userinfo_response = await client.get(
                    "https://www.googleapis.com/oauth2/v2/userinfo",
                    headers={"Authorization": f"Bearer {access_token_google}"}
                )
                
                if userinfo_response.status_code != 200:
                    raise HTTPException(status_code=400, detail="Impossible de récupérer les infos utilisateur")
                
                google_user = userinfo_response.json()
                user_info = {
                    "id": google_user["id"],
                    "email": google_user["email"],
                    "name": google_user.get("name", google_user["email"].split("@")[0]),
                    "picture": google_user.get("picture")
                }
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Error during OAuth: {e}")
            raise HTTPException(status_code=400, detail="Erreur d'authentification Google")
    else:
        raise HTTPException(status_code=400, detail="Code ou credential requis")
    
    # Find or create user
    existing_user = await db.users.find_one({"google_id": user_info["id"]}, {"_id": 0})
    
    if existing_user:
        # Update existing user
        update_data = {
            "last_login": datetime.now(timezone.utc).isoformat(),
            "name": user_info["name"],
            "picture": user_info.get("picture")
        }
        if access_token_google:
            update_data["access_token"] = access_token_google
        if refresh_token_google:
            update_data["refresh_token"] = refresh_token_google
            
        await db.users.update_one(
            {"google_id": user_info["id"]},
            {"$set": update_data}
        )
        user = User(**existing_user)
        user.last_login = datetime.now(timezone.utc)
    else:
        # Create new user
        user = User(
            google_id=user_info["id"],
            email=user_info["email"],
            name=user_info["name"],
            picture=user_info.get("picture"),
            access_token=access_token_google,
            refresh_token=refresh_token_google
        )
        user_doc = user.model_dump()
        user_doc["created_at"] = user_doc["created_at"].isoformat()
        user_doc["last_login"] = user_doc["last_login"].isoformat()
        if user_doc.get("token_expiry"):
            user_doc["token_expiry"] = user_doc["token_expiry"].isoformat()
        await db.users.insert_one(user_doc)
    
    # Create JWT token
    jwt_token = create_jwt_token(user.id, user.email)
    
    return TokenResponse(
        access_token=jwt_token,
        user=UserResponse(
            id=user.id,
            email=user.email,
            name=user.name,
            picture=user.picture,
            created_at=user.created_at,
            last_login=user.last_login
        )
    )


@router.get("/me", response_model=UserResponse)
async def get_me(current_user: User = Depends(get_current_user)):
    """Get the current authenticated user's information."""
    return UserResponse(
        id=current_user.id,
        email=current_user.email,
        name=current_user.name,
        picture=current_user.picture,
        created_at=current_user.created_at,
        last_login=current_user.last_login
    )


@router.post("/logout")
async def logout():
    """Logout the user (client-side token removal)."""
    return {"message": "Déconnexion réussie"}
