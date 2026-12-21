# Backend v4.0.0
Actions: bootstrap, saveRecord, deleteRecord, convertQuotation, uploadFile,
getFileUrl, deleteFile, saveSettings, search, assistant, exportData,
importData, markAllRead.
Server math: Area×Rate, equivalents, one Discount %, GST optional CGST+SGST,
paid/outstanding, visit charges. Draft/Rejected/Cancelled/Expired excluded
from totals. Basic/PAN numbering locked. Overpayment + linked-delete guards.
8 roles enforced server-side; hosted app derives role from viewer identity
(owner preview only). Standalone: no login, protect deployment.
$Logo = Get-ChildItem "C:\Users\Secure\Downloads" -Filter "*.png" -File -Recurse |
Where-Object { $_.Name -match '(?i)mmb|marwal|logo' } |
Select-Object -First 1

if ($Logo) {
    Copy-Item $Logo.FullName "$Destination\mmb-logo.png" -Force
    Write-Host "MMB LOGO COPIED SUCCESSFULLY" -ForegroundColor Green
} else {
    Write-Host "Logo not found" -ForegroundColor Red
}