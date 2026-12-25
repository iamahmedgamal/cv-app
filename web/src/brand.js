// Public brand comes from the owner-approved identity. Never use this display name as a storage or auth key.
import identity from '../../app-name.json';
export const APP_NAME = identity.name_latin;
export const APP_NAME_AR = identity.name_ar;
export const STORE_SUBTITLE = identity.subtitle;
export const displayBrand = lang => lang === 'ar' ? APP_NAME_AR : APP_NAME;

// The version the app shows in its own bar. It is a real number because the site is public: a build tag like
// "0.1.0-local" tells every visitor they are looking at somebody's development copy. It matches the Android build's
// versionName, so the two halves of the product do not drift apart.
export const APP_VERSION = '0.2.0';
