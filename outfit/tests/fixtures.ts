import sharp from 'sharp';
export async function testImage() {
  return sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="480"><rect width="320" height="480" fill="#d9b9a9"/><rect x="60" y="70" width="200" height="300" rx="30" fill="#7969cf"/><path d="M60 220 L260 120 L230 400Z" fill="#587c69"/><circle cx="160" cy="100" r="40" fill="#e8cfba"/></svg>')).png().toBuffer();
}
