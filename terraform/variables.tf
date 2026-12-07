variable "aws_region" {
  type        = string
  description = "AWS region for resources (ACM for CloudFront must be in us-east-1)"
  default     = "us-east-1"
}

variable "domain_name" {
  type        = string
  description = "Custom domain name for public static hosting"
  default     = "tlav.mgomez.ch"
}

variable "route53_zone_id" {
  type        = string
  description = "Route53 Hosted Zone ID for mgomez.ch"
  default     = "Z4UK4SXNHFYDM"
}

variable "bucket_name" {
  type        = string
  description = "S3 bucket name for hosting static files"
  default     = "tlav-mgomez-ch"
}
