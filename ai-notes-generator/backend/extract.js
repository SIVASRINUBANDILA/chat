const pdfParse = require('pdf-parse');
const officeParser = require('officeparser');

async function extractTextFromBuffer(buffer, mimeType, extension) {
  const ext = (extension || '').toLowerCase().replace('.', '');
  
  if (ext === 'txt' || mimeType === 'text/plain') {
    return buffer.toString('utf-8');
  }
  
  if (ext === 'pdf' || mimeType === 'application/pdf') {
    const data = await pdfParse(buffer);
    return data.text;
  }
  
  if (['docx', 'doc', 'pptx', 'ppt', 'xlsx', 'xls'].includes(ext) || 
      mimeType.includes('officedocument') || 
      mimeType.includes('msword') || 
      mimeType.includes('powerpoint') ||
      mimeType.includes('excel')) {
    try {
      const text = await officeParser.parseOffice(buffer);
      return text;
    } catch (err) {
      console.error('[Extract] OfficeParser direct buffer parse failed, trying temporary file fallback:', err);
      const fs = require('fs');
      const path = require('path');
      const tempDir = path.join(__dirname, '../temp');
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
      }
      const tempPath = path.join(tempDir, `temp_${Date.now()}.${ext}`);
      fs.writeFileSync(tempPath, buffer);
      try {
        const text = await officeParser.parseOffice(tempPath);
        fs.unlinkSync(tempPath);
        return text;
      } catch (fallbackErr) {
        if (fs.existsSync(tempPath)) {
          fs.unlinkSync(tempPath);
        }
        throw fallbackErr;
      }
    }
  }
  
  throw new Error(`Unsupported file type: ${ext || mimeType}`);
}

module.exports = { extractTextFromBuffer };
