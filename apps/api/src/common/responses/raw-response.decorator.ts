import { SetMetadata } from '@nestjs/common';

export const RAW_RESPONSE = 'response:raw';

/** Sends the value as it is, without the envelope. */
export const RawResponse = () => SetMetadata(RAW_RESPONSE, true);
