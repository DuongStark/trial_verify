import { canonicalEmail, isDisposableEmail } from './email-rules.js';

describe('canonicalEmail', () => {
  it.each([
    ['  Alice@Example.COM ', 'alice@example.com'],
    ['an+promo@example.com', 'an@example.com'],
    ['nguyen.van.a@gmail.com', 'nguyenvana@gmail.com'],
    ['Nguyen.Van.A+1@GMAIL.com', 'nguyenvana@gmail.com'],
    ['nguyenvana@googlemail.com', 'nguyenvana@gmail.com'],
    ['nguyen.van.a@ptit.edu.vn', 'nguyen.van.a@ptit.edu.vn'],
    ['+chi-co-tag@example.com', '+chi-co-tag@example.com'],
  ])('%s → %s', (input, expected) => {
    expect(canonicalEmail(input)).toBe(expected);
  });
});

describe('isDisposableEmail', () => {
  it.each([
    'an@mailinator.com',
    'an@YOPMAIL.com',
    'an@abc.mailinator.com',
  ])('chặn tempmail: %s', (email) => {
    expect(isDisposableEmail(email)).toBe(true);
  });

  it.each([
    'an@gmail.com',
    'an@outlook.com',
    'an@ptit.edu.vn',
    'an@example.com',
  ])('cho qua email thường: %s', (email) => {
    expect(isDisposableEmail(email)).toBe(false);
  });
});
