# Requirements Document

## Introduction

This document specifies requirements for enhancing the DermAI skin classification system. DermAI uses MobileNetV2 CNN to classify skin images into four types: normal, kering (dry), berminyak (oily), and berjerawat (acne). The enhancements focus on improving model evaluation capabilities, dataset management, batch processing, security, user experience, and system observability.

## Glossary

- **DermAI_System**: The complete skin classification application including backend API and frontend interface
- **Classification_Model**: The MobileNetV2 CNN model that classifies skin types
- **Prediction_Engine**: The component that processes images and returns classification results
- **Dataset_Manager**: The component responsible for managing training images and labels
- **Admin_Dashboard**: The administrative interface for monitoring system metrics and model performance
- **User_Dashboard**: The user-facing interface for viewing prediction history and analytics
- **Training_Service**: The component that handles model training operations
- **Export_Service**: The component that handles exporting models and prediction results
- **Rate_Limiter**: The component that enforces API request limits per user or IP address
- **Audit_Logger**: The component that records system events and user actions
- **Notification_Service**: The component that delivers notifications to users
- **Model_Registry**: The storage and versioning system for trained models
- **Batch_Processor**: The component that handles multiple image predictions in a single request

## Requirements

### Requirement 1: Model Performance Evaluation

**User Story:** As a data scientist, I want to view comprehensive model evaluation metrics, so that I can assess classification performance across all skin types.

#### Acceptance Criteria

1. WHEN a model training completes, THE Training_Service SHALL calculate confusion matrix for all four skin type classes
2. WHEN a model training completes, THE Training_Service SHALL calculate precision, recall, and F1-score for each skin type class
3. WHEN a model training completes, THE Training_Service SHALL store evaluation metrics in the database with timestamp and model identifier
4. THE Admin_Dashboard SHALL display confusion matrix as a visual heatmap
5. THE Admin_Dashboard SHALL display precision, recall, and F1-score values for each class
6. WHEN evaluation metrics are unavailable, THE Admin_Dashboard SHALL display a message indicating no metrics exist

### Requirement 2: Model Export and Import

**User Story:** As an administrator, I want to export and import trained models, so that I can backup models and deploy them across environments.

#### Acceptance Criteria

1. WHEN an administrator requests model export, THE Export_Service SHALL package the model weights, architecture, and metadata into a single file
2. THE Export_Service SHALL include model version, training date, and evaluation metrics in the export metadata
3. WHEN an administrator uploads a model file, THE DermAI_System SHALL validate the file format and structure
4. WHEN a valid model file is uploaded, THE DermAI_System SHALL import the model into the Model_Registry
5. IF an invalid model file is uploaded, THEN THE DermAI_System SHALL return a descriptive error message
6. THE DermAI_System SHALL prevent importing models with duplicate version identifiers

### Requirement 3: Batch Image Prediction

**User Story:** As a user, I want to upload multiple images at once, so that I can classify several skin images efficiently.

#### Acceptance Criteria

1. WHEN a user uploads multiple images, THE Batch_Processor SHALL accept up to 10 images per request
2. THE Batch_Processor SHALL process each image through the Classification_Model
3. THE Batch_Processor SHALL return predictions for all images with individual confidence scores
4. WHEN any image in the batch fails validation, THE Batch_Processor SHALL return predictions for valid images and error messages for invalid ones
5. THE Batch_Processor SHALL complete processing within 30 seconds for a batch of 10 images
6. THE DermAI_System SHALL store all batch predictions in the prediction history with batch identifier

### Requirement 4: Prediction History Integration

**User Story:** As a user, I want to view my complete prediction history with real data, so that I can track my skin classification results over time.

#### Acceptance Criteria

1. WHEN a prediction is made, THE Prediction_Engine SHALL store the prediction with user identifier, timestamp, image reference, classification result, and confidence score
2. WHEN a user requests prediction history, THE DermAI_System SHALL retrieve all predictions for that user ordered by timestamp descending
3. THE User_Dashboard SHALL display prediction history including date, skin type classification, and confidence score
4. THE User_Dashboard SHALL allow filtering predictions by date range and skin type
5. WHEN no predictions exist for a user, THE User_Dashboard SHALL display a message indicating empty history

### Requirement 5: API Rate Limiting

**User Story:** As a system administrator, I want to enforce API rate limits, so that I can prevent abuse and ensure fair resource usage.

#### Acceptance Criteria

1. THE Rate_Limiter SHALL enforce a limit of 100 requests per hour per authenticated user
2. THE Rate_Limiter SHALL enforce a limit of 20 requests per hour per IP address for unauthenticated requests
3. WHEN a user exceeds the rate limit, THE DermAI_System SHALL return HTTP 429 status code with retry-after header
4. THE Rate_Limiter SHALL reset request counts every hour
5. WHERE an administrator role is assigned, THE Rate_Limiter SHALL apply a limit of 1000 requests per hour

### Requirement 6: Security Enhancements

**User Story:** As a security engineer, I want improved API security measures, so that I can protect user data and prevent unauthorized access.

#### Acceptance Criteria

1. THE DermAI_System SHALL validate and sanitize all file uploads to prevent malicious content
2. THE DermAI_System SHALL enforce HTTPS for all API endpoints in production environments
3. WHEN a user uploads an image, THE DermAI_System SHALL verify the file is a valid image format (JPEG, PNG, or WebP)
4. THE DermAI_System SHALL limit uploaded image file size to 10 MB
5. THE DermAI_System SHALL implement CORS policies restricting requests to authorized domains
6. THE Audit_Logger SHALL record all authentication attempts, failed and successful

### Requirement 7: Comprehensive Logging System

**User Story:** As a system administrator, I want detailed application logs, so that I can troubleshoot issues and monitor system health.

#### Acceptance Criteria

1. THE Audit_Logger SHALL record all API requests with timestamp, endpoint, user identifier, and response status
2. THE Audit_Logger SHALL record all prediction operations with image identifier, classification result, and processing time
3. THE Audit_Logger SHALL record all training operations with start time, end time, and final metrics
4. WHEN an error occurs, THE Audit_Logger SHALL record the error message, stack trace, and context information
5. THE Audit_Logger SHALL write logs to structured JSON format
6. THE DermAI_System SHALL rotate log files daily and retain logs for 30 days

### Requirement 8: Dataset Balancing

**User Story:** As a data scientist, I want to balance the training dataset, so that the model performs equally well across all skin types.

#### Acceptance Criteria

1. THE Dataset_Manager SHALL report current class distribution showing image counts per skin type
2. THE Dataset_Manager SHALL identify underrepresented classes with fewer than 150 images
3. WHERE data augmentation is enabled, THE Dataset_Manager SHALL generate synthetic images for underrepresented classes
4. THE Dataset_Manager SHALL apply augmentation techniques including rotation, flip, brightness adjustment, and zoom
5. THE Dataset_Manager SHALL balance the dataset to achieve at least 150 images per class before training
6. THE Dataset_Manager SHALL preserve original images separately from augmented images

### Requirement 9: Data Augmentation Configuration

**User Story:** As a data scientist, I want to configure data augmentation parameters, so that I can optimize synthetic data generation for better model performance.

#### Acceptance Criteria

1. THE Dataset_Manager SHALL accept configuration for rotation range in degrees
2. THE Dataset_Manager SHALL accept configuration for horizontal and vertical flip probability
3. THE Dataset_Manager SHALL accept configuration for brightness adjustment range
4. THE Dataset_Manager SHALL accept configuration for zoom range percentage
5. WHEN augmentation is applied, THE Dataset_Manager SHALL apply configured transformations randomly to each image
6. THE Dataset_Manager SHALL validate that augmentation parameters are within acceptable ranges

### Requirement 10: Model Versioning System

**User Story:** As a data scientist, I want to version trained models, so that I can track model evolution and rollback if needed.

#### Acceptance Criteria

1. WHEN a model training completes, THE Model_Registry SHALL assign a unique version identifier using semantic versioning
2. THE Model_Registry SHALL store model weights, training parameters, and evaluation metrics for each version
3. THE Model_Registry SHALL maintain a history of all model versions with creation timestamps
4. THE Admin_Dashboard SHALL display all available model versions with their metrics
5. WHEN an administrator selects a model version, THE DermAI_System SHALL set that version as the active prediction model
6. THE Model_Registry SHALL prevent deletion of the currently active model version

### Requirement 11: Model Comparison Testing

**User Story:** As a data scientist, I want to compare two model versions on the same test set, so that I can determine which model performs better.

#### Acceptance Criteria

1. WHEN an administrator selects two model versions, THE DermAI_System SHALL load both models
2. THE DermAI_System SHALL evaluate both models on the same validation dataset
3. THE Admin_Dashboard SHALL display side-by-side comparison of evaluation metrics for both models
4. THE Admin_Dashboard SHALL highlight the better-performing model for each metric
5. THE DermAI_System SHALL complete comparison within 60 seconds for a validation set of 100 images

### Requirement 12: Dashboard Analytics Integration

**User Story:** As an administrator, I want to view real-time system analytics, so that I can monitor usage patterns and system performance.

#### Acceptance Criteria

1. THE Admin_Dashboard SHALL display total number of predictions made in the last 24 hours, 7 days, and 30 days
2. THE Admin_Dashboard SHALL display distribution of predictions across all four skin types
3. THE Admin_Dashboard SHALL display average prediction confidence score
4. THE Admin_Dashboard SHALL display number of active users in the last 7 days
5. THE Admin_Dashboard SHALL display current dataset size and class distribution
6. THE Admin_Dashboard SHALL refresh analytics data every 60 seconds

### Requirement 13: User Profile Management

**User Story:** As a user, I want to manage my profile settings, so that I can customize my experience and update my information.

#### Acceptance Criteria

1. THE User_Dashboard SHALL display user profile information including name, email, and registration date
2. WHEN a user updates profile information, THE DermAI_System SHALL validate the new information
3. WHEN a user changes email address, THE DermAI_System SHALL send verification email to the new address
4. THE DermAI_System SHALL allow users to change their password with current password verification
5. THE DermAI_System SHALL enforce password complexity requirements of minimum 8 characters with letters and numbers
6. WHEN profile updates succeed, THE DermAI_System SHALL display a confirmation message

### Requirement 14: Notification System

**User Story:** As a user, I want to receive notifications about important events, so that I stay informed about my predictions and system updates.

#### Acceptance Criteria

1. WHEN a batch prediction completes, THE Notification_Service SHALL send a notification to the requesting user
2. WHEN a model training completes, THE Notification_Service SHALL send a notification to administrators
3. THE User_Dashboard SHALL display unread notifications with timestamp and message
4. WHEN a user clicks a notification, THE Notification_Service SHALL mark it as read
5. THE DermAI_System SHALL retain notifications for 30 days
6. THE User_Dashboard SHALL allow users to enable or disable notification types in settings

### Requirement 15: PDF Export of Predictions

**User Story:** As a user, I want to export my prediction results to PDF, so that I can save or share my skin classification history.

#### Acceptance Criteria

1. WHEN a user requests PDF export, THE Export_Service SHALL generate a PDF document containing prediction history
2. THE Export_Service SHALL include user name, export date, and DermAI branding in the PDF header
3. THE Export_Service SHALL include prediction date, skin type classification, confidence score, and thumbnail image for each prediction
4. THE Export_Service SHALL format the PDF with clear sections and readable typography
5. THE Export_Service SHALL complete PDF generation within 10 seconds for 50 predictions
6. WHEN PDF generation succeeds, THE DermAI_System SHALL trigger download in the user's browser

### Requirement 16: Mobile Responsive Design

**User Story:** As a mobile user, I want the interface to work well on my phone, so that I can use DermAI on any device.

#### Acceptance Criteria

1. THE User_Dashboard SHALL display correctly on screen widths from 320px to 1920px
2. THE User_Dashboard SHALL use responsive layouts that adapt to portrait and landscape orientations
3. WHEN viewed on mobile devices, THE User_Dashboard SHALL provide touch-friendly buttons with minimum 44px touch targets
4. THE User_Dashboard SHALL optimize image uploads for mobile bandwidth
5. THE User_Dashboard SHALL maintain readability with appropriate font sizes on all screen sizes
6. THE Admin_Dashboard SHALL provide horizontal scrolling for data tables on narrow screens

### Requirement 17: Theme Customization

**User Story:** As a user, I want to switch between dark and light modes, so that I can use the application comfortably in different lighting conditions.

#### Acceptance Criteria

1. THE User_Dashboard SHALL provide a theme toggle control in the user interface
2. WHEN a user selects dark mode, THE User_Dashboard SHALL apply dark color scheme to all interface elements
3. WHEN a user selects light mode, THE User_Dashboard SHALL apply light color scheme to all interface elements
4. THE DermAI_System SHALL persist theme preference in user settings
5. WHEN a user logs in, THE User_Dashboard SHALL apply the user's saved theme preference
6. THE User_Dashboard SHALL ensure text contrast ratios meet WCAG AA standards in both themes

### Requirement 18: Unit Test Coverage

**User Story:** As a developer, I want comprehensive unit tests, so that I can ensure code quality and prevent regressions.

#### Acceptance Criteria

1. THE DermAI_System SHALL include unit tests for all API endpoint handlers
2. THE DermAI_System SHALL include unit tests for the Prediction_Engine classification logic
3. THE DermAI_System SHALL include unit tests for the Dataset_Manager balancing and augmentation functions
4. THE DermAI_System SHALL include unit tests for the Rate_Limiter enforcement logic
5. THE DermAI_System SHALL include unit tests for the Export_Service file generation functions
6. THE DermAI_System SHALL achieve minimum 80% code coverage for backend services

### Requirement 19: Training History Database Integration

**User Story:** As an administrator, I want training history stored reliably, so that I can track model training progress and outcomes over time.

#### Acceptance Criteria

1. WHEN a training session starts, THE Training_Service SHALL create a training record with start timestamp and parameters
2. WHEN a training session completes, THE Training_Service SHALL update the training record with end timestamp, final loss, and accuracy
3. WHEN a training session fails, THE Training_Service SHALL update the training record with error message and failure timestamp
4. THE Training_Service SHALL store training metrics for each epoch including loss and accuracy
5. THE Admin_Dashboard SHALL display training history with status, duration, and final metrics
6. THE DermAI_System SHALL retain training history records indefinitely for audit purposes

## Notes

This requirements document addresses the current issues identified in the DermAI system:
- Requirements 4 and 12 address the mock data issue in AdminDashboard and PredictionHistory components
- Requirement 19 addresses the training history database update testing need
- Requirements 8 and 9 address the dataset imbalance issue

The requirements follow EARS patterns and INCOSE quality rules to ensure clarity, testability, and completeness.
