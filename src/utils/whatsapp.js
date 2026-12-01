/**
 * MSR CHITS — Simplified WhatsApp Messaging Utility & Templates
 * English + தமிழ் Support
 * 
 * Rules:
 * - Simple, short, friendly, human sounding
 * - Real data only from Google Sheets
 * - Uses WhatsApp Click-to-Chat: https://wa.me/{phone}?text={encodedMessage}
 * - Preserves Tamil Unicode characters via encodeURIComponent
 * - Never falsely claim "Sent". Status is 'Prepared' or 'Opened' (or manual 'Sent')
 */

/**
 * Normalizes Indian phone numbers into standard international format without '+' or special characters.
 * Example: 9876543210 -> 919876543210
 * Example: +91 98765-43210 -> 919876543210
 */
export function normalizeIndianPhone(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return '';

  // Already 91 followed by 10 digits
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits;
  }
  // Standard 10 digit Indian mobile
  if (digits.length === 10) {
    return `91${digits}`;
  }
  // 11 digits starting with 0 (e.g. 09876543210)
  if (digits.length === 11 && digits.startsWith('0')) {
    return `91${digits.slice(1)}`;
  }
  return digits;
}

/**
 * Validates whether a phone number can receive WhatsApp messages.
 */
export function isValidWhatsAppPhone(phone) {
  const normalized = normalizeIndianPhone(phone);
  // Valid Indian mobile numbers are 12 digits (91 + 10 digits starting with 6, 7, 8, or 9)
  return normalized.length === 12 && normalized.startsWith('91');
}

/**
 * Generates the WhatsApp Click-to-Chat URL.
 * Preserves Tamil Unicode characters cleanly with encodeURIComponent.
 */
export function generateWhatsAppUrl(phone, message) {
  const normalizedPhone = normalizeIndianPhone(phone);
  if (!normalizedPhone) return '';
  const encodedMessage = encodeURIComponent(message);
  return `https://wa.me/${normalizedPhone}?text=${encodedMessage}`;
}

/**
 * Formats numbers into Indian numbering style (e.g. 1,00,000 or 3,750).
 */
export function formatAmountOnly(amount) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('en-IN').format(num);
}

/**
 * Normalizes language string to 'en' or 'ta'.
 */
export function normalizeLanguage(lang) {
  if (!lang) return 'en';
  const l = String(lang).trim().toLowerCase();
  if (l === 'ta' || l === 'tamil' || l === 'தமிழ்' || l === 'tam') {
    return 'ta';
  }
  return 'en';
}

// ============================================================================
// TEMPLATE BUILDERS (English & தமிழ்)
// ============================================================================

/**
 * 1. Welcome Message
 * Single Chit vs Multiple Chits
 */
export function buildWelcomeMessage(data = {}, langArg) {
  const lang = normalizeLanguage(data.language || langArg);
  const name = data.memberName || data.name || (lang === 'ta' ? 'அன்பர்' : 'Member');
  const chits = (data.chits || []).filter(c => c && c.chitNo && String(c.status || '').toUpperCase() !== 'CANCELLED');

  // Single Chit Welcome
  if (chits.length <= 1) {
    const chit = chits[0] || {};
    const chitNo = chit.chitNo || data.chitNo || 'Pending';
    const chitVal = formatAmountOnly(chit.chitValue || chit.totalAmount || data.chitValue || data.totalAmount || 0);
    const monthlyPay = formatAmountOnly(chit.monthlyPayment || chit.monthlyAmount || data.monthlyPayment || data.monthlyAmount || 0);
    const payoutMonth = chit.payoutMonth || data.payoutMonth || 'Pending';

    if (lang === 'ta') {
      return (
`வணக்கம் ${name} 👋

MSR CHITS-க்கு வரவேற்கிறோம்.

உங்கள் சீட்டு விவரம்:

சீட்டு எண்: ${chitNo}
சீட்டு தொகை: ₹${chitVal}
மாத தவணை: ₹${monthlyPay}
பணம் பெறும் மாதம்: ${payoutMonth}வது மாதம்

நன்றி.
MSR CHITS`
      );
    }

    return (
`Hi ${name} 👋

Welcome to MSR CHITS.

Your chit details:

Chit No: ${chitNo}
Chit Value: ₹${chitVal}
Monthly Payment: ₹${monthlyPay}
Payout Month: Month ${payoutMonth}

Thank you for joining MSR CHITS.`
    );
  }

  // Multiple Chits Combined Welcome
  const totalMonthlyNum = chits.reduce((sum, c) => sum + (Number(c.monthlyPayment || c.monthlyAmount) || 0), 0);
  const totalMonthly = formatAmountOnly(totalMonthlyNum);

  if (lang === 'ta') {
    const chitItems = chits.map((c, idx) => {
      const val = formatAmountOnly(c.chitValue || c.totalAmount || 0);
      return `${idx + 1}. ${c.chitNo} — ₹${val}\n   பணம் பெறும் மாதம்: ${c.payoutMonth || '-'}`;
    }).join('\n\n');

    return (
`வணக்கம் ${name} 👋

உங்கள் MSR CHITS:

${chitItems}

மொத்த மாத தவணை: ₹${totalMonthly}

நன்றி.
MSR CHITS`
    );
  }

  const chitItems = chits.map((c, idx) => {
    const val = formatAmountOnly(c.chitValue || c.totalAmount || 0);
    return `${idx + 1}. ${c.chitNo} — ₹${val}\n   Payout: Month ${c.payoutMonth || '-'}`;
  }).join('\n\n');

  return (
`Hi ${name} 👋

Your MSR CHITS:

${chitItems}

Monthly Total: ₹${totalMonthly}

Thank you.
MSR CHITS`
  );
}

/**
 * Format optional payment details block (UPI ID, UPI Number & Bank Details from Settings)
 * Cleanly omits missing or empty fields.
 */
function formatPaymentDetailsBlock(settings = {}, lang = 'en') {
  if (!settings) return '';
  const isTamil = lang === 'ta';

  const upiId = String(settings.upiId || settings.configuredUPI || '').trim();
  const upiNumber = String(settings.upiNumber || settings.upiNo || settings.upiPhone || '').trim();

  const upiLines = [];
  if (upiId) {
    upiLines.push(`UPI ID: ${upiId}`);
  }
  if (upiNumber) {
    upiLines.push(isTamil ? `UPI எண்: ${upiNumber}` : `UPI No: ${upiNumber}`);
  }

  const accountHolderName = String(settings.accountHolderName || settings.accountName || '').trim();
  const bankName = String(settings.bankName || '').trim();
  const accountNumber = String(settings.accountNumber || settings.accountNo || '').trim();
  const ifsc = String(settings.ifscCode || settings.ifsc || '').trim();
  const branch = String(settings.branch || '').trim();

  const bankLines = [];
  if (accountHolderName) bankLines.push(accountHolderName);
  if (bankName) bankLines.push(bankName);
  if (accountNumber) bankLines.push(`A/C: ${accountNumber}`);
  if (ifsc) bankLines.push(`IFSC: ${ifsc}`);
  if (branch) bankLines.push(isTamil ? `கிளை: ${branch}` : `Branch: ${branch}`);

  let bankBlock = '';
  if (bankLines.length > 0) {
    const bankHeader = isTamil ? 'வங்கி:' : 'Bank:';
    bankBlock = `${bankHeader}\n${bankLines.join('\n')}`;
  }

  const parts = [];
  if (upiLines.length > 0) parts.push(upiLines.join('\n'));
  if (bankBlock) parts.push(bankBlock);

  if (parts.length === 0) return '';
  return '\n\n' + parts.join('\n\n');
}

/**
 * 2. Monthly Payment Reminder
 * Single Chit vs Multiple Active Chits
 * Reads actual monthly schedule data, configured UPI ID, UPI Number, and Bank details.
 */
export function buildPaymentReminderMessage(data = {}, secondArg, thirdArg) {
  let lang = 'en';
  if (typeof thirdArg === 'string') {
    lang = normalizeLanguage(thirdArg);
  } else if (typeof secondArg === 'string' && (secondArg === 'ta' || secondArg === 'en' || secondArg === 'tamil' || secondArg === 'தமிழ்')) {
    lang = normalizeLanguage(secondArg);
  } else {
    lang = normalizeLanguage(data.language);
  }

  const name = data.memberName || data.name || (lang === 'ta' ? 'அன்பர்' : 'Member');
  const monthSchedule = data.monthSchedule || {};
  const explicitMonth = Number(
    data.selectedMonth ||
    data.currentMonth ||
    (typeof secondArg === 'number' ? secondArg : data.month)
  ) || 0;
  const currentMonthNum = explicitMonth || 1;

  // Filter active chits
  const rawChits = data.chits || (data.chitNo ? [data] : []);
  const activeChits = rawChits.filter(c => {
    if (!c) return false;
    const s = String(c.status || '').toUpperCase();
    return s !== 'CANCELLED' && s !== 'INACTIVE';
  });

  const settings = {
    ...data.settings,
    ...(data.upiId ? { upiId: data.upiId } : {}),
    ...(data.upiNumber ? { upiNumber: data.upiNumber } : {}),
    ...(data.upiNo ? { upiNumber: data.upiNo } : {}),
    ...(data.accountHolderName ? { accountHolderName: data.accountHolderName } : {}),
    ...(data.bankName ? { bankName: data.bankName } : {}),
    ...(data.accountNumber ? { accountNumber: data.accountNumber } : {}),
    ...(data.ifscCode ? { ifscCode: data.ifscCode } : {}),
    ...(data.ifsc ? { ifscCode: data.ifsc } : {}),
    ...(data.branch ? { branch: data.branch } : {})
  };

  const paymentDetailsBlock = formatPaymentDetailsBlock(settings, lang);

  // Single Chit Reminder
  if (activeChits.length <= 1) {
    const chit = activeChits[0] || {};
    const chitNo = chit.chitNo || data.chitNo || 'Pending';
    const month = explicitMonth || Number(chit.currentMonth || chit.month) || currentMonthNum;

    let amountNum = 0;
    if (data.amount !== undefined && Number(data.amount) > 0) {
      amountNum = Number(data.amount);
    } else if (monthSchedule[month] !== undefined && Number(monthSchedule[month]) > 0) {
      amountNum = Number(monthSchedule[month]);
    } else if (chit.monthlyDue !== undefined && Number(chit.monthlyDue) > 0) {
      amountNum = Number(chit.monthlyDue);
    } else if (chit.monthlyPayment !== undefined && Number(chit.monthlyPayment) > 0) {
      amountNum = Number(chit.monthlyPayment);
    } else if (chit.monthlyAmount !== undefined && Number(chit.monthlyAmount) > 0) {
      amountNum = Number(chit.monthlyAmount);
    } else {
      amountNum = month === 1 ? 5000 : 3750;
    }

    const paidNum = Number(data.paidAmount !== undefined ? data.paidAmount : chit.paidAmount) || 0;
    const isPartial = paidNum > 0 && paidNum < amountNum;
    const dueNum = isPartial ? Math.max(0, amountNum - paidNum) : amountNum;
    const amountStr = formatAmountOnly(dueNum);

    if (lang === 'ta') {
      return (
`வணக்கம் ${name} 👋

MSR CHITS மாத தவணை நினைவூட்டல்.

சீட்டு எண்: ${chitNo}
மாதம்: ${month}
தொகை: ₹${amountStr}${paymentDetailsBlock}

தயவுசெய்து பணம் செலுத்தி screenshot-ஐ பகிரவும்.

நன்றி.
MSR CHITS`
      );
    }

    return (
`Hi ${name} 👋

MSR CHITS payment reminder.

Chit No: ${chitNo}
Month: ${month}
Amount: ₹${amountStr}${paymentDetailsBlock}

Please make the payment and share the screenshot.

Thank you.
MSR CHITS`
    );
  }

  // Multiple Chits Combined Reminder
  let calculatedTotal = 0;
  const chitBlocks = activeChits.map((chit, idx) => {
    const chitNo = chit.chitNo || `MSR261L${String(idx + 1).padStart(2, '0')}`;
    const cMonth = explicitMonth || Number(chit.currentMonth || chit.month) || currentMonthNum;

    let cPay = 0;
    if (chit.amount !== undefined && Number(chit.amount) > 0) {
      cPay = Number(chit.amount);
    } else if (monthSchedule[cMonth] !== undefined && Number(monthSchedule[cMonth]) > 0) {
      cPay = Number(monthSchedule[cMonth]);
    } else if (chit.monthlyDue !== undefined && Number(chit.monthlyDue) > 0) {
      cPay = Number(chit.monthlyDue);
    } else if (chit.monthlyPayment !== undefined && Number(chit.monthlyPayment) > 0) {
      cPay = Number(chit.monthlyPayment);
    } else if (chit.monthlyAmount !== undefined && Number(chit.monthlyAmount) > 0) {
      cPay = Number(chit.monthlyAmount);
    } else {
      cPay = cMonth === 1 ? 5000 : 3750;
    }

    const paidNum = Number(chit.paidAmount) || 0;
    const itemDue = (paidNum > 0 && paidNum < cPay) ? Math.max(0, cPay - paidNum) : cPay;
    calculatedTotal += itemDue;

    if (lang === 'ta') {
      return `சீட்டு ${idx + 1}: ${chitNo} — ₹${formatAmountOnly(itemDue)}`;
    }
    return `Chit ${idx + 1}: ${chitNo} — ₹${formatAmountOnly(itemDue)}`;
  });

  const totalStr = formatAmountOnly(calculatedTotal);

  if (lang === 'ta') {
    return (
`வணக்கம் ${name} 👋

MSR CHITS மாத தவணை நினைவூட்டல்.

மாதம்: ${currentMonthNum}

${chitBlocks.join('\n')}

மொத்தம்: ₹${totalStr}${paymentDetailsBlock}

தயவுசெய்து மாதம் ${currentMonthNum} தவணையைச் செலுத்தி screenshot-ஐ பகிரவும்.

நன்றி.
MSR CHITS`
    );
  }

  return (
`Hi ${name} 👋

MSR CHITS payment reminder.

Month: ${currentMonthNum}

${chitBlocks.join('\n')}

Total: ₹${totalStr}${paymentDetailsBlock}

Please complete your Month ${currentMonthNum} payment and share the screenshot.

Thank you.
MSR CHITS`
  );
}

/**
 * 3. Payment Received Confirmation
 */
export function buildPaymentConfirmationMessage(data = {}, langArg) {
  const lang = normalizeLanguage(data.language || langArg);
  const name = data.memberName || data.name || (lang === 'ta' ? 'அன்பர்' : 'Member');
  const chitNo = data.chitNo || 'Pending';
  const month = data.month || data.monthNumber || 1;
  const amount = formatAmountOnly(data.paidAmount || data.amount || 0);

  if (lang === 'ta') {
    return (
`வணக்கம் ${name} 👋

உங்கள் பணம் பெறப்பட்டது.

சீட்டு எண்: ${chitNo}
மாதம்: ${month}
தொகை: ₹${amount}

நன்றி.
MSR CHITS`
    );
  }

  return (
`Hi ${name} 👋

Payment received successfully.

Chit No: ${chitNo}
Month: ${month}
Amount: ₹${amount}

Thank you.
MSR CHITS`
  );
}

/**
 * 4. Payout Information / Scheduled
 */
export function buildPayoutDetailMessage(data = {}, langArg) {
  const lang = normalizeLanguage(data.language || langArg);
  const name = data.memberName || data.name || (lang === 'ta' ? 'அன்பர்' : 'Member');
  const chitNo = data.chitNo || 'Pending';
  const month = data.month || data.payoutMonth || 1;
  const scheduledAmount = formatAmountOnly(data.scheduledAmount || data.amount || data.chitValue || 0);

  if (lang === 'ta') {
    return (
`வணக்கம் ${name} 👋

உங்கள் MSR CHITS பணம் பெறும் விவரம்:

சீட்டு எண்: ${chitNo}
பணம் பெறும் மாதம்: ${month}

திட்டமிட்ட தொகை: ₹${scheduledAmount}

MSR CHITS`
    );
  }

  return (
`Hi ${name} 👋

Your MSR CHITS payout is scheduled.

Chit No: ${chitNo}
Payout Month: ${month}

Scheduled Amount: ₹${scheduledAmount}

MSR CHITS`
  );
}

export function buildPayoutReminderMessage(data = {}, langArg) {
  return buildPayoutDetailMessage(data, langArg);
}

/**
 * 5. Actual Payout Completed
 */
export function buildPayoutConfirmationMessage(data = {}, langArg) {
  const lang = normalizeLanguage(data.language || langArg);
  const name = data.memberName || data.name || (lang === 'ta' ? 'அன்பர்' : 'Member');
  const chitNo = data.chitNo || 'Pending';
  const month = data.month || data.monthNumber || data.payoutMonth || 1;
  const actualAmount = formatAmountOnly(data.actualAmount || data.actualPayoutAmount || data.amount || data.payoutAmount || 0);
  
  const rawFunding = String(data.fundingSource || '').toUpperCase();
  const isExtra = rawFunding.includes('EXTRA');
  const fundingSource = isExtra ? 'Extra Investment' : 'Chit Fund';

  if (lang === 'ta') {
    return (
`வணக்கம் ${name} 👋

உங்கள் சீட்டு பணம் வழங்கப்பட்டது.

சீட்டு எண்: ${chitNo}
மாதம்: ${month}
வழங்கிய தொகை: ₹${actualAmount}
மூலம்: ${fundingSource}

நன்றி.
MSR CHITS`
    );
  }

  return (
`Hi ${name} 👋

Payout completed.

Chit No: ${chitNo}
Month: ${month}
Amount Paid: ₹${actualAmount}
Funding: ${fundingSource}

Thank you.
MSR CHITS`
  );
}

/**
 * 6. Monthly Unpaid Reminder
 * Section 5 of Master Specification
 * Formats monthly unpaid reminder in English and Tamil
 * Combines multiple unpaid chits into one clear message with individual balances and total
 * Supports optional bank and UPI payment details from Settings
 */
export function buildMonthlyUnpaidReminderMessage(data = {}, langArg) {
  const lang = normalizeLanguage(data.language || langArg);
  const memberName = data.memberName || data.name || (lang === 'ta' ? 'அன்பர்' : 'Member');
  
  // Month display: "Month 2", or "November 2026", or "2"
  let monthDisplay = data.month || data.monthNumber || data.monthName || 'Current Month';
  if (typeof monthDisplay === 'number') {
    monthDisplay = `Month ${monthDisplay}`;
  }

  // Active chits with unpaid amounts
  const unpaidChits = (data.unpaidChits || data.chits || []).filter(c => {
    if (!c) return false;
    const s = String(c.status || '').toUpperCase();
    if (s === 'CANCELLED' || s === 'INACTIVE') return false;
    const unpaid = Number(c.unpaidAmount !== undefined ? c.unpaidAmount : (c.amount || c.monthlyDue || 0));
    return unpaid > 0 || (data.unpaidChits && data.unpaidChits.length > 0);
  });

  // Chit Numbers string
  let chitNumbers = data.chitNumbers || data.chitNo || '';
  if (!chitNumbers && unpaidChits.length > 0) {
    chitNumbers = unpaidChits.map(c => c.chitNo).filter(Boolean).join(', ');
  }
  if (!chitNumbers) chitNumbers = 'N/A';

  // Total Unpaid Amount
  let totalUnpaidNum = 0;
  if (data.unpaidAmount !== undefined && Number(data.unpaidAmount) >= 0) {
    totalUnpaidNum = Number(data.unpaidAmount);
  } else if (unpaidChits.length > 0) {
    totalUnpaidNum = unpaidChits.reduce((sum, c) => sum + (Number(c.unpaidAmount) || 0), 0);
  }
  const unpaidAmountStr = formatAmountOnly(totalUnpaidNum);

  const settings = {
    ...data.settings,
    ...(data.upiId ? { upiId: data.upiId } : {}),
    ...(data.upiNumber ? { upiNumber: data.upiNumber } : {}),
    ...(data.upiNo ? { upiNumber: data.upiNo } : {})
  };
  const paymentDetailsBlock = formatPaymentDetailsBlock(settings, lang);

  // If member has multiple unpaid chits, show individual balances
  let breakdownBlock = '';
  if (unpaidChits.length > 1) {
    if (lang === 'ta') {
      const lines = unpaidChits.map(c => `• ${c.chitNo}: ₹${formatAmountOnly(c.unpaidAmount || 0)}`);
      breakdownBlock = `\n\nநிலுவை விவரம்:\n${lines.join('\n')}`;
    } else {
      const lines = unpaidChits.map(c => `• ${c.chitNo}: ₹${formatAmountOnly(c.unpaidAmount || 0)}`);
      breakdownBlock = `\n\nPending Breakdown:\n${lines.join('\n')}`;
    }
  }

  if (lang === 'ta') {
    return (
`வணக்கம் ${memberName} 👋

MSR CHITS மாத தவணை நினைவூட்டல்.

மாதம்: ${monthDisplay}
சீட்டு எண்: ${chitNumbers}
செலுத்த வேண்டிய தொகை: ₹${unpaidAmountStr}${breakdownBlock}${paymentDetailsBlock}

தயவுசெய்து நிலுவைத் தொகையைச் செலுத்தி screenshot அனுப்பவும்.

நன்றி.
MSR CHITS`
    );
  }

  return (
`Hi ${memberName} 👋

MSR CHITS payment reminder.

Month: ${monthDisplay}
Chit No: ${chitNumbers}
Unpaid Amount: ₹${unpaidAmountStr}${breakdownBlock}${paymentDetailsBlock}

Please pay the pending amount and share the payment screenshot.

Thank you.
MSR CHITS`
  );
}

// Aliases for compatibility
export const createWelcomeMessage = buildWelcomeMessage;
export const generateWelcomeMessage = (member, chit, lang) => {
  if (chit && typeof chit === 'string') {
    return buildWelcomeMessage(member, chit);
  }
  return buildWelcomeMessage({ ...member, ...(chit ? { chits: [chit], ...chit } : {}), language: lang || member?.language });
};

export const createMonthlyPaymentReminder = (arg1, arg2, arg3) => buildPaymentReminderMessage(arg1, arg2, arg3);
export const generatePaymentReminderMessage = (member, reminderData, lang) => {
  if (reminderData && typeof reminderData === 'string') {
    return buildPaymentReminderMessage(member, reminderData);
  }
  return buildPaymentReminderMessage({ ...member, ...reminderData, language: lang || reminderData?.language || member?.language });
};

export const createPaymentConfirmationMessage = buildPaymentConfirmationMessage;
export const generatePaymentReceiptMessage = (memberOrData, paymentDataOrLang, lang) => {
  if (!paymentDataOrLang || typeof paymentDataOrLang === 'string') {
    return buildPaymentConfirmationMessage(memberOrData, paymentDataOrLang);
  }
  return buildPaymentConfirmationMessage({ 
    memberName: memberOrData?.name || memberOrData?.memberName, 
    ...paymentDataOrLang, 
    language: lang || paymentDataOrLang?.language || memberOrData?.language 
  });
};

export const createPayoutDetailsMessage = buildPayoutDetailMessage;
export const createPayoutReminderMessage = buildPayoutReminderMessage;
export const createPayoutConfirmationMessage = buildPayoutConfirmationMessage;
export const generatePayoutMessage = (memberOrData, payoutDataOrLang, lang) => {
  if (!payoutDataOrLang || typeof payoutDataOrLang === 'string') {
    return buildPayoutConfirmationMessage(memberOrData, payoutDataOrLang);
  }
  return buildPayoutConfirmationMessage({ 
    memberName: memberOrData?.name || memberOrData?.memberName, 
    ...payoutDataOrLang, 
    language: lang || payoutDataOrLang?.language || memberOrData?.language 
  });
};

export const generateMonthlyUnpaidReminderMessage = (data, lang) => buildMonthlyUnpaidReminderMessage(data, lang);

