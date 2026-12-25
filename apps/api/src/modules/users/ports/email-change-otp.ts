import type { IssueOtpInput, VerifyOtpInput } from '../../auth/otp.service.js';

/** One-time codes for email changes, owned by the auth module. */
export abstract class EmailChangeOtp {
  abstract readonly ttlMinutes: number;
  abstract issueCode(input: IssueOtpInput): Promise<string>;
  /** Consumes a valid code once and returns its stored target. */
  abstract verifyCode(input: VerifyOtpInput): Promise<string | undefined>;
}
