using Application.Audit;
using Application.Common.Enums;
using Application.Common.Interfaces.Services;
using Application.Features.RegistrationRequests.Common;
using Application.Models;
using Application.Models.Errors;
using FluentValidation;
using Infrastructure.Persistence.SQLServer.Contexts;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Pcea.Core.Net.AuditTrail.Attributes;
using Pcea.Core.Net.Authorization.Application.Attributes;
using Tools.Logging;

namespace Application.Features.RegistrationRequests.UpdateRegistrationRequest;

[AuditParameters(
    Category = nameof(AuditCategory.RegistrationRequest),
    Action = nameof(AuditAction.RegistrationRequestUpdated)
)]
[WithPermission(nameof(AppPermission.UpdateRegistrationRequest))]
public class UpdateRegistrationRequestCommand : RegistrationRequestCommandBase, IRequest<Result<Guid>> { }

public class UpdateRegistrationRequestCommandValidator
    : RegistrationRequestValidationBase<UpdateRegistrationRequestCommand>
{
    public UpdateRegistrationRequestCommandValidator(ReadOnlyDbContext context, TimeProvider timeProvider)
        : base(context, timeProvider)
    {
        When(
            r => r.RegistrationRequest != null,
            () =>
                RuleFor(r => r.RegistrationRequest!.Id)
                    .NotEmpty()
                    .WithMessage(ValidationErrorCode.Required.ToString())
        );
    }
}

public class UpdateRegistrationRequestCommandHandler(
    WritableDbContext context,
    ICurrentUserService currentUserService,
    RegistrationRequestService requestService,
    CitizenService citizenService
) : IRequestHandler<UpdateRegistrationRequestCommand, Result<Guid>>
{
    public async Task<Result<Guid>> Handle(
        UpdateRegistrationRequestCommand command,
        CancellationToken cancellationToken
    )
    {
        using var activity = ActivitySourceLog.CQRS.Start();

        // Enforces ownership/status and reconciles supporting documents.
        await requestService.PrepareDaoForUpdate(command, cancellationToken);

        var requestModel = command.RegistrationRequest!;
        var citizenModel = requestModel.Citizen;

        var registrationRequest = await context
            .RegistrationRequests.Include(r => r.Citizen)
            .FirstAsync(r => r.Id == requestModel.Id, cancellationToken);

        if (citizenModel.NewFather != null)
        {
            citizenModel.FatherId = await citizenService.CreateNewCitizenAsync(
                citizenModel.NewFather,
                cancellationToken
            );
        }
        if (citizenModel.NewMother != null)
        {
            citizenModel.MotherId = await citizenService.CreateNewCitizenAsync(
                citizenModel.NewMother,
                cancellationToken
            );
        }

        registrationRequest.RequestType = requestModel.RequestType;
        registrationRequest.ReasonForRejection = requestModel.Comment;
        registrationRequest.DistrictId = requestModel.DistrictId!.Value;
        registrationRequest.LastUpdaterId = currentUserService.UserId;

        var citizen = registrationRequest.Citizen;
        citizen.Gender = citizenModel.Gender;
        citizen.FirstName = citizenModel.FirstName;
        citizen.LastName = citizenModel.LastName;
        citizen.BirthDate = citizenModel.BirthDate;
        citizen.BirthPlace = citizenModel.BirthPlace;
        citizen.MaritalStatus = citizenModel.MaritalStatus;
        citizen.MarriedName = citizenModel.MarriedName;
        citizen.Nationality = citizenModel.Nationality;
        citizen.Profession = citizenModel.Profession;
        citizen.Email = citizenModel.Email;
        citizen.PhysicalAddress = citizenModel.PhysicalAddress;
        citizen.PostalAddress = citizenModel.PostalAddress;
        citizen.FatherId = citizenModel.FatherId;
        citizen.MotherId = citizenModel.MotherId;

        activity.AddParameter(registrationRequest, r => r.Id);

        await context.SaveChangesAsync(cancellationToken);

        return AuditResult<Guid>.From(registrationRequest.Reference, registrationRequest.Id);
    }
}
