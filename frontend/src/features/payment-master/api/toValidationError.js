import { ApiError } from '../../../lib/api/ApiError.js';
import { ValidationError } from '../lib/accountStore.js';

/**
 * Run a request; a 400 with field messages becomes the ValidationError the forms
 * already show ({ field: message }), anything else is passed on.
 */
export async function withFieldErrors(request) {
  try {
    return await request();
  } catch (err) {
    if (err instanceof ApiError && err.status === 400 && err.fieldErrors && Object.keys(err.fieldErrors).length) {
      throw new ValidationError(err.fieldErrors);
    }
    throw err;
  }
}
