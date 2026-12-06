using Application.Common.Enums;
using Application.Exceptions;
using Application.Exceptions.Auth;
using Application.Features.Common.Citizen;
using Application.Features.RegistrationRequests.Common;
using Application.Features.RegistrationRequests.UpdateRegistrationRequest;
using Application.Models.Errors;
using Application.UnitTests.Common;
using FluentAssertions;
using Infrastructure.Persistence.SQLServer.Contexts;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ValidationException = Application.Exceptions.ValidationException;

namespace Application.UnitTests.Features.RegistrationRequests
{
    public class UpdateRegistrationRequestTest : TestBase
    {
        [Fact]
        public async Task UpdateRegistrationRequestTest_ShouldFail_WhenPermissionMissing()
        {
            // Arrange
            var serviceProvider = CreateServiceCollection(mockAuthorization: false).BuildServiceProvider();

            var command = new UpdateRegistrationRequestCommand();

            // Act & Assert
            await FluentActions
                .Invoking(() => serviceProvider.SendAsync(command))
                .Should()
                .ThrowAsync<UserAccessException>();
        }

        [Fact]
        public async Task UpdateRegistrationRequestTest_ShouldReturnValidationException_WhenRegistrationRequestMissing()
        {
            // Arrange
            var serviceProvider = CreateServiceCollection().BuildServiceProvider();
            await SetupCurrentUserAsync(
                serviceProvider,
                permissions: [AppPermission.UpdateRegistrationRequest]
            );

            var command = new UpdateRegistrationRequestCommand();

            // Act
            var result = await FluentActions
                .Invoking(() => serviceProvider.SendAsync(command))
                .Should()
                .ThrowAsync<ValidationException>();

            // Assert
            AssertValidationException(
                result.Subject,
                nameof(RegistrationRequestCommandBase.RegistrationRequest),
                ValidationErrorCode.Required
            );
        }

        [Fact]
        public async Task UpdateRegistrationRequestTest_ShouldReturnValidationException_WhenIdMissing()
        {
            // Arrange
            var serviceProvider = CreateServiceCollection().BuildServiceProvider();
            await SetupCurrentUserAsync(
                serviceProvider,
                permissions: [AppPermission.UpdateRegistrationRequest]
            );
            var context = serviceProvider.GetRequiredService<WritableDbContext>();
            var timeProvider = serviceProvider.GetRequiredService<TimeProvider>();

            var district = await CreateDistrictAsync(context, level: ElectoralDistrictLevel.VotingLocation);
            var registrationRequest = BuildValidRegistrationRequestModel(district.Id, timeProvider);
            registrationRequest.Id = null;

            var command = new UpdateRegistrationRequestCommand { RegistrationRequest = registrationRequest };

            // Act
            var result = await FluentActions
                .Invoking(() => serviceProvider.SendAsync(command))
                .Should()
                .ThrowAsync<ValidationException>();

            // Assert
            AssertValidationException(
                result.Subject,
                nameof(RegistrationRequestModel.Id),
                ValidationErrorCode.Required
            );
        }

        [Fact]
        public async Task UpdateRegistrationRequestTest_ShouldThrowNotFoundException_WhenRegistrationRequestDoesNotExist()
        {
            // Arrange
            var serviceProvider = CreateServiceCollection().BuildServiceProvider();
            var currentUser = await SetupCurrentUserAsync(
                serviceProvider,
                permissions: [AppPermission.UpdateRegistrationRequest]
            );
            var context = serviceProvider.GetRequiredService<WritableDbContext>();
            var timeProvider = serviceProvider.GetRequiredService<TimeProvider>();

            var district = await CreateDistrictAsync(context, level: ElectoralDistrictLevel.VotingLocation);
            var registrationRequest = BuildValidRegistrationRequestModel(district.Id, timeProvider);
            registrationRequest.Id = Guid.NewGuid();

            var command = new UpdateRegistrationRequestCommand { RegistrationRequest = registrationRequest };
            _ = currentUser;

            // Act & Assert
            await FluentActions
                .Invoking(() => serviceProvider.SendAsync(command))
                .Should()
                .ThrowAsync<NotFoundException>();
        }

        [Fact]
        public async Task UpdateRegistrationRequestTest_ShouldThrowUserAccessException_WhenNotOwnedByCurrentUser()
        {
            // Arrange
            var serviceProvider = CreateServiceCollection().BuildServiceProvider();
            await SetupCurrentUserAsync(
                serviceProvider,
                permissions: [AppPermission.UpdateRegistrationRequest]
            );
            var context = serviceProvider.GetRequiredService<WritableDbContext>();
            var timeProvider = serviceProvider.GetRequiredService<TimeProvider>();

            var otherUser = await CreateUserAsync(serviceProvider, email: "other@yopmail.com");
            var existingRequest = await CreateRegistrationRequestAsync(context, timeProvider, otherUser.Id);

            var registrationRequest = BuildValidRegistrationRequestModel(existingRequest.DistrictId, timeProvider);
            registrationRequest.Id = existingRequest.Id;

            var command = new UpdateRegistrationRequestCommand { RegistrationRequest = registrationRequest };

            // Act & Assert
            await FluentActions
                .Invoking(() => serviceProvider.SendAsync(command))
                .Should()
                .ThrowAsync<UserAccessException>();
        }

        [Theory]
        [InlineData(RegistrationStatus.Approved)]
        [InlineData(RegistrationStatus.Rejected)]
        public async Task UpdateRegistrationRequestTest_ShouldThrow_WhenStatusAlreadyProcessed(
            RegistrationStatus status
        )
        {
            // Arrange
            var serviceProvider = CreateServiceCollection().BuildServiceProvider();
            var currentUser = await SetupCurrentUserAsync(
                serviceProvider,
                permissions: [AppPermission.UpdateRegistrationRequest]
            );
            var context = serviceProvider.GetRequiredService<WritableDbContext>();
            var timeProvider = serviceProvider.GetRequiredService<TimeProvider>();

            var existingRequest = await CreateRegistrationRequestAsync(
                context,
                timeProvider,
                currentUser.Id,
                status: status
            );

            var registrationRequest = BuildValidRegistrationRequestModel(existingRequest.DistrictId, timeProvider);
            registrationRequest.Id = existingRequest.Id;

            var command = new UpdateRegistrationRequestCommand { RegistrationRequest = registrationRequest };

            // Act & Assert
            await FluentActions.Invoking(() => serviceProvider.SendAsync(command)).Should().ThrowAsync<Exception>();
        }

        [Fact]
        public async Task UpdateRegistrationRequestTest_ShouldSucceed_WhenOwnedByUserAndToBeProcessed()
        {
            // Arrange
            var serviceProvider = CreateServiceCollection().BuildServiceProvider();
            var currentUser = await SetupCurrentUserAsync(
                serviceProvider,
                permissions: [AppPermission.UpdateRegistrationRequest]
            );
            var context = serviceProvider.GetRequiredService<WritableDbContext>();
            var timeProvider = serviceProvider.GetRequiredService<TimeProvider>();

            var existingRequest = await CreateRegistrationRequestAsync(context, timeProvider, currentUser.Id);

            var registrationRequest = BuildValidRegistrationRequestModel(existingRequest.DistrictId, timeProvider);
            registrationRequest.Id = existingRequest.Id;
            registrationRequest.Citizen!.FirstName = "UpdatedFirstName";

            var command = new UpdateRegistrationRequestCommand { RegistrationRequest = registrationRequest };
            context.ChangeTracker.Clear();

            // Act
            var result = await serviceProvider.SendAsync(command);

            // Assert
            result.Should().NotBeNull();
            result.Data.Should().Be(existingRequest.Id);

            var updated = await context
                .RegistrationRequests.Include(r => r.Citizen)
                .FirstOrDefaultAsync(r => r.Id == existingRequest.Id);
            updated.Should().NotBeNull();
            updated!.Citizen.FirstName.Should().Be("UpdatedFirstName");
            updated.LastUpdaterId.Should().Be(currentUser.Id);
        }

        private static RegistrationRequestModel BuildValidRegistrationRequestModel(
            long? districtId,
            TimeProvider timeProvider
        )
        {
            return new RegistrationRequestModel
            {
                DistrictId = districtId,
                RequestType = RegistrationRequestType.RegistrationRequest,
                Citizen = new CitizenModel
                {
                    Gender = Gender.Masculine,
                    FirstName = "Harvey",
                    LastName = "Specter",
                    BirthDate = timeProvider.GetUtcNow().AddYears(-25),
                    BirthPlace = "Yamoussoukro",
                    MaritalStatus = MaritalStatus.Single,
                    Nationality = "Ivoirienne",
                    PhysicalAddress = "123 Main St",
                    PostalAddress = "BP 123 Abidjan",
                    NewFather = BuildValidBasicCitizenModel(timeProvider, "Robert", "Specter"),
                    NewMother = BuildValidBasicCitizenModel(timeProvider, "Lily", "Specter"),
                },
            };
        }

        private static BasicCitizenModel BuildValidBasicCitizenModel(
            TimeProvider timeProvider,
            string firstName,
            string lastName
        )
        {
            return new BasicCitizenModel
            {
                Gender = Gender.Masculine,
                FirstName = firstName,
                LastName = lastName,
                BirthDate = timeProvider.GetUtcNow().AddYears(-50),
                BirthPlace = "Yamoussoukro",
                Nationality = "Ivoirienne",
            };
        }
    }
}
