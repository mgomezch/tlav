output "domain_name" {
  value       = var.domain_name
  description = "The public custom domain for The Last Antivirus"
}

output "public_url" {
  value       = "https://${var.domain_name}"
  description = "Public HTTPS URL"
}

output "s3_bucket" {
  value       = aws_s3_bucket.static.id
  description = "S3 bucket storing static web assets"
}

output "cloudfront_distribution_id" {
  value       = aws_cloudfront_distribution.cdn.id
  description = "CloudFront distribution ID for cache invalidation"
}

output "cloudfront_domain_name" {
  value       = aws_cloudfront_distribution.cdn.domain_name
  description = "Direct CloudFront distribution domain"
}
