import { md, mdLink } from '../markup';
import type {
  AccountDeactivatedData,
  EmailChangedData,
  GoogleLinkedData,
  PasswordChangedData,
  PasswordResetData,
  StaffInviteData,
  TemplateDef,
} from '../types';

// 4.1 Password reset
export const passwordReset: TemplateDef<PasswordResetData> = {
  subject: () => 'Reset your Altitude Learning Lab password',
  preheader: (d) => `This link works for ${d.expiresInMinutes} minutes. Didn't ask? You can ignore this email.`,
  why: (d) => md`You're receiving this because someone asked to reset the password for the Altitude Learning Lab account linked to ${d.email}.`,
  blocks: (d) => [
    { h1: 'Reset your password' },
    { p: md`Hi ${d.firstName}, we got a request to reset the password for **${d.email}**. Use the button below to choose a new one.` },
    { btn: ['Reset password', d.resetUrl] },
    { small: md`This link expires in ${d.expiresInMinutes} minutes and can only be used once.` },
    { note: ['info', md`**Didn't ask for this?** You can ignore this email. Your password won't change unless you use the link.`] },
    { fallback: d.resetUrl },
  ],
};

// 4.2 Staff invite
export const staffInvite: TemplateDef<StaffInviteData> = {
  subject: (d) => `${d.inviterName} invited you to Altitude Learning Lab`,
  preheader: (d) => `Join as ${d.roleLabel}. Your invite link works for 7 days.`,
  why: (d) => md`You're receiving this because ${d.inviterName} invited ${d.email} to the Altitude Learning Lab admin. If you weren't expecting it, you can ignore this email.`,
  blocks: (d) => [
    { eyebrow: ['info', 'STAFF INVITE'] },
    { h1: "You've been invited to the team" },
    { p: md`Hi ${d.firstName}, **${d.inviterName}** has added you to Altitude Learning Lab as **${d.roleLabel}**.` },
    {
      kv: [
        ['Role', d.roleLabel],
        ['Access', d.roleDescription],
        ['Invited by', d.inviterName],
        ['Your sign-in', d.email],
      ],
    },
    ...(d.inviteNote ? [{ quote: [d.inviterName, d.inviteNote] as [string, string] }] : []),
    { btn: ['Accept invite', d.acceptUrl] },
    { small: md`This invite expires on ${d.expiresAt}. After that, ask ${d.inviterName} to send a new one.` },
    { fallback: d.acceptUrl },
  ],
};

// 4.3 Password changed
export const passwordChanged: TemplateDef<PasswordChangedData> = {
  subject: () => 'Your Altitude Learning Lab password was changed',
  preheader: () => "If this was you, there's nothing else to do. If not, reset it now.",
  why: () => md`You're receiving this security notice because the password on your Altitude Learning Lab account changed. We send it for every password change.`,
  blocks: (d) => [
    { eyebrow: ['info', 'SECURITY NOTICE'] },
    { h1: 'Your password was changed' },
    { p: md`Hi ${d.firstName}, the password for **${d.email}** has just been changed.` },
    { kv: [['When', d.changedAt], ...(d.device ? [['Device', d.device] as [string, string]] : [])] },
    { p: md`If this was you, there's nothing else to do.` },
    { note: ['danger', md`**Wasn't you?** Reset your password straight away, then email ${supportLink(d)} so we can check your account.`] },
    { btn: ['Reset password', d.resetUrl] },
  ],
};

// 4.13 Email address changed (sent to the OLD address)
export const emailChanged: TemplateDef<EmailChangedData> = {
  subject: () => 'Your Altitude Learning Lab email was changed',
  preheader: (d) => `Your sign-in email is now ${d.newEmailMasked}. If this wasn't you, contact us straight away.`,
  why: (d) => md`You're receiving this security notice at your previous address, ${d.email}, because the email on your Altitude Learning Lab account changed.`,
  blocks: (d) => [
    { eyebrow: ['info', 'SECURITY NOTICE'] },
    { h1: 'Your email address was changed' },
    { p: md`Hi ${d.firstName}, the email address on your Altitude Learning Lab account has been changed. We're letting you know at your old address.` },
    {
      kv: [
        ['Old address', d.email],
        ['New address', d.newEmailMasked],
        ['When', d.changedAt],
        ['Changed by', d.changedBy],
      ],
    },
    { p: md`If this was you, there's nothing else to do. Future emails will go to the new address.` },
    { note: ['danger', md`**Wasn't you?** Email ${supportLink(d)} straight away, or reply to this email, so we can secure your account.`] },
  ],
};

// Google sign-in linked to an existing password account (not in the original mockup)
export const googleLinked: TemplateDef<GoogleLinkedData> = {
  subject: () => 'Google sign-in was added to your Altitude Learning Lab account',
  preheader: () => "If this was you, there's nothing else to do. If not, reset your password now.",
  why: () => md`You're receiving this security notice because Google sign-in was linked to your Altitude Learning Lab account. We send it whenever that happens.`,
  blocks: (d) => [
    { eyebrow: ['info', 'SECURITY NOTICE'] },
    { h1: 'Google sign-in was added' },
    { p: md`Hi ${d.firstName}, someone signed in to Altitude Learning Lab with the Google account **${d.googleEmail}**, which uses the same email address as your account. We linked it, so you can now sign in with Google or with your password.` },
    { kv: [['When', d.linkedAt], ['Google account', d.googleEmail], ...(d.device ? [['Device', d.device] as [string, string]] : [])] },
    { p: md`If this was you, there's nothing else to do.` },
    { note: ['danger', md`**Wasn't you?** Reset your password straight away, then email ${supportLink(d)} so we can check your account.`] },
    { btn: ['Reset password', d.resetUrl] },
  ],
};

// 4.14 Account deactivated
export const accountDeactivated: TemplateDef<AccountDeactivatedData> = {
  subject: () => 'Your Altitude Learning Lab account has been deactivated',
  preheader: () => "You can't sign in for now. Your purchases and certificates are kept safe.",
  why: (d) => md`You're receiving this because the Altitude Learning Lab account for ${d.email} was deactivated.`,
  blocks: (d) => [
    { h1: 'Your account has been deactivated' },
    { p: md`Hi ${d.firstName}, your Altitude Learning Lab account (**${d.email}**) was deactivated on ${d.deactivatedAt}.` },
    { h2: 'What this means' },
    {
      kv: [
        ['Signing in', "You can't sign in or open your courses"],
        ['Purchases', 'Kept on record. Nothing is refunded or deleted'],
        ['Certificates', 'Kept. Verify links keep working'],
        ['Progress', 'Saved, ready if your account is reactivated'],
      ],
    },
    { note: ['info', md`**Think this is a mistake?** Email ${supportLink(d)} or reply to this email and we'll look into it.`] },
  ],
};

const supportLink = (d: { supportEmail: string }) => mdLink(d.supportEmail, `mailto:${d.supportEmail}`);
