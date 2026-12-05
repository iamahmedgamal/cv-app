// Shared types. Port of src/types.ts (structural parts only; profiles are dynamic JObj trees).
package app.cvbuilder.importer

class ImportError(val code: String, message: String) : Exception(message)
